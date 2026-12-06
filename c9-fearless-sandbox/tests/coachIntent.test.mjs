import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { DRAFT_SEQUENCE, getSimulatorPickProfiles } from "../src/draftEngine.mjs";
import { buildIntentAlignment, buildPostDraftAnalysis } from "../src/draftAnalytics.mjs";
import {
  applySimulatorAction,
  createSimulatorSession,
  restoreSimulatorSession,
  toPublicSimulatorSession,
} from "../src/simulatorSession.mjs";

const require = createRequire(import.meta.url);
const championCatalog = getSimulatorPickProfiles(require("../src/champion-roles.json").champions);
const roleFitCatalog = {
  Aatrox: { roles: ["TOP"], archetypes: ["ENGAGE", "DIVE"] },
  Ahri: { roles: ["MID"], archetypes: ["CONTROL_MAGE"] },
  Alistar: { roles: ["SUPPORT"], archetypes: ["ENGAGE", "TANK"] },
  Aphelios: { roles: ["BOT"], archetypes: ["HYPERCARRY", "SCALING"] },
  Ashe: { roles: ["BOT"], archetypes: ["ENGAGE", "UTILITY_ADC"] },
  Azir: { roles: ["MID"], archetypes: ["CONTROL_MAGE", "SCALING"] },
};

function makeSession(picks = [], coachIntent) {
  return {
    userSide: "blue",
    actions: picks.map(({ champion, role, side = "blue" }, index) => ({
      step: index,
      side,
      type: "pick",
      champion,
      role,
    })),
    ...(coachIntent === undefined ? {} : { coachIntent }),
  };
}

function completeManualDraft(coachIntent) {
  let session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog, coachIntent });
  while (!session.finished) {
    const step = session.turn;
    const used = new Set(session.actions.map((action) => action.champion));
    const champion = Object.keys(championCatalog).find((name) => (
      !used.has(name) && (step.action !== "pick" || championCatalog[name].roles.includes(step.role))
    ));
    assert.ok(champion, `test catalog should have an unused champion for step ${step.step}`);
    session = applySimulatorAction(session, {
      actionType: step.action,
      championName: champion,
      side: step.side,
      ...(step.role ? { role: step.role } : {}),
    }, { championCatalog });
  }
  return session;
}

test("all-Auto intent has full heuristic alignment and no conflicts", () => {
  const alignment = buildIntentAlignment(makeSession(), roleFitCatalog, { destination: "MidFirst" });
  assert.equal(alignment.score, 100);
  assert.equal(alignment.source, "heuristic");
  assert.deepEqual(alignment.conflicts, []);
});

test("matching preferred escort is supported", () => {
  const alignment = buildIntentAlignment(makeSession([], { preferredEscort: "MidFirst" }), roleFitCatalog, { destination: "MidFirst" });
  assert.equal(alignment.breakdown.escort.supported, true);
  assert.ok(alignment.score >= 70);
});

test("contradictory preferred escort produces an actionable conflict", () => {
  const alignment = buildIntentAlignment(makeSession([], { preferredEscort: "TopFirst" }), roleFitCatalog, { destination: "MidFirst" });
  assert.equal(alignment.breakdown.escort.supported, false);
  assert.match(alignment.conflicts[0]?.message ?? "", /prefer|draft|consider/i);
  assert.ok(alignment.score < 70);
});

test("preferred lane with no assigned picks has zero contribution", () => {
  const alignment = buildIntentAlignment(makeSession([], { priorityLane: "MID" }), roleFitCatalog);
  assert.equal(alignment.breakdown.priorityLane.supported, false);
  assert.equal(alignment.breakdown.priorityLane.picksInLane, 0);
  assert.equal(alignment.breakdown.priorityLane.contribution, 0);
});

test("preferred lane rejects picks with low curated role fit", () => {
  const alignment = buildIntentAlignment(
    makeSession([{ champion: "Ahri", role: "TOP" }], { priorityLane: "TOP" }),
    roleFitCatalog,
  );
  assert.equal(alignment.breakdown.priorityLane.comfortScore, 0);
  assert.equal(alignment.breakdown.priorityLane.supported, false);
});

test("priority-lane fit uses the pick role and its curated archetypes", () => {
  const alignment = buildIntentAlignment(
    makeSession([{ champion: "Aatrox", role: "TOP" }], { priorityLane: "TOP" }),
    roleFitCatalog,
  );
  assert.equal(alignment.breakdown.priorityLane.comfortScore, 100);
  assert.equal(alignment.breakdown.priorityLane.supported, true);
  assert.match(alignment.breakdown.priorityLane.note, /role\/archetype fit proxy/);
});

test("early playstyle is supported by three ENGAGE archetype picks", () => {
  const catalog = {
    A: { roles: ["TOP"], archetypes: ["ENGAGE"] },
    B: { roles: ["JUNGLE"], archetypes: ["ENGAGE"] },
    C: { roles: ["MID"], archetypes: ["ENGAGE"] },
  };
  const alignment = buildIntentAlignment(makeSession([
    { champion: "A", role: "TOP" },
    { champion: "B", role: "JUNGLE" },
    { champion: "C", role: "MID" },
  ], { playstyle: "early" }), catalog);
  assert.equal(alignment.breakdown.playstyle.supported, true);
  assert.equal(alignment.breakdown.playstyle.count, 3);
});

test("late playstyle with no scaling archetypes is unsupported", () => {
  const catalog = {
    Aatrox: { roles: ["TOP"], archetypes: ["ENGAGE", "DIVE"] },
    Ahri: { roles: ["MID"], archetypes: ["ASSASSIN"] },
  };
  const alignment = buildIntentAlignment(makeSession([
    { champion: "Aatrox", role: "TOP" },
    { champion: "Ahri", role: "MID" },
  ], { playstyle: "late" }), catalog);
  assert.equal(alignment.breakdown.playstyle.supported, false);
  assert.equal(alignment.breakdown.playstyle.count, 0);
});

test("missing champion roles safely returns full neutral alignment with a note", () => {
  const alignment = buildIntentAlignment(makeSession([], { priorityLane: "MID" }), null);
  assert.equal(alignment.score, 100);
  assert.ok(alignment.notes.includes("no_champion_roles"));
});

test("partial intent and partial draft are handled without throwing", () => {
  const alignment = buildIntentAlignment(
    makeSession([{ champion: "Aatrox", role: "TOP" }], { preferredEscort: "MidFirst" }),
    roleFitCatalog,
    { recommendation: "Top lane" },
  );
  assert.equal(Number.isFinite(alignment.score), true);
  assert.equal(alignment.source, "heuristic");
});

test("absent coach intent defaults to all Auto", () => {
  const alignment = buildIntentAlignment(makeSession(), roleFitCatalog);
  assert.equal(alignment.score, 100);
  assert.deepEqual(alignment.conflicts, []);
});

test("coach intent updates survive stateless restoration and appear in post-draft analysis", () => {
  const session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog });
  assert.deepEqual(session.coachIntent, {
    preferredEscort: "Auto",
    priorityLane: "Auto",
    playstyle: "Auto",
  });
  const updated = applySimulatorAction(session, { actionType: "intent", coachIntent: { playstyle: "early" } }, { championCatalog });
  const restored = restoreSimulatorSession(updated.sessionId, championCatalog);
  assert.equal(restored.coachIntent.playstyle, "early");
  assert.equal(restored.coachIntent.priorityLane, "Auto");
  assert.deepEqual(toPublicSimulatorSession(restored, championCatalog).coachIntent, restored.coachIntent);

  let complete = completeManualDraft({ playstyle: "early" });
  const analysis = buildPostDraftAnalysis(complete, championCatalog, {});
  assert.equal(analysis.intentAlignment.source, "heuristic");
  assert.equal(Number.isFinite(analysis.intentAlignment.score), true);
  assert.equal(complete.actions.length, DRAFT_SEQUENCE.length);
});