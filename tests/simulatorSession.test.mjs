import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySimulatorAction,
  createSimulatorSession,
  restoreSimulatorSession,
  toPublicSimulatorSession,
} from "../src/simulatorSession.mjs";
import { DRAFT_SEQUENCE } from "../src/draftEngine.mjs";
import { buildPostDraftAnalysis } from "../src/draftAnalytics.mjs";

const championCatalog = Object.fromEntries([
  ["Aatrox", ["TOP"]], ["Ahri", ["MID"]], ["Alistar", ["SUPPORT"]], ["Aphelios", ["BOT"]],
  ["Ashe", ["BOT"]], ["Azir", ["MID"]], ["Bard", ["SUPPORT"]], ["Braum", ["SUPPORT"]],
  ["Caitlyn", ["BOT"]], ["Camille", ["TOP"]], ["Dr. Mundo", ["TOP", "JUNGLE"]],
  ["Ezreal", ["BOT"]], ["Fiora", ["TOP"]], ["Galio", ["MID", "SUPPORT"]], ["Gnar", ["TOP"]],
  ["Gwen", ["TOP"]], ["Hecarim", ["JUNGLE"]], ["Jax", ["TOP"]], ["Jhin", ["BOT"]],
  ["Jinx", ["BOT"]], ["Kalista", ["BOT"]], ["Kindred", ["JUNGLE"]], ["LeBlanc", ["MID"]],
  ["Lee Sin", ["JUNGLE"]], ["Leona", ["SUPPORT"]], ["Lillia", ["JUNGLE"]], ["Lulu", ["SUPPORT"]],
  ["Malphite", ["TOP"]], ["Maokai", ["JUNGLE", "SUPPORT"]], ["Milio", ["SUPPORT"]],
  ["Nami", ["SUPPORT"]], ["Nautilus", ["SUPPORT"]], ["Nidalee", ["JUNGLE"]],
  ["Nocturne", ["JUNGLE"]], ["Orianna", ["MID"]], ["Ornn", ["TOP"]], ["Poppy", ["TOP", "JUNGLE"]],
  ["Rakan", ["SUPPORT"]], ["Rell", ["SUPPORT"]], ["Renata Glasc", ["SUPPORT"]],
  ["Renekton", ["TOP"]], ["Ryze", ["MID"]], ["Sejuani", ["JUNGLE"]], ["Sivir", ["BOT"]],
  ["Skarner", ["JUNGLE"]], ["Smolder", ["BOT"]], ["Sylas", ["MID", "TOP"]],
  ["Syndra", ["MID"]], ["Taliyah", ["MID"]], ["Thresh", ["SUPPORT"]], ["Tristana", ["BOT"]],
  ["Varus", ["BOT"]], ["Viego", ["JUNGLE"]], ["Vi", ["JUNGLE"]], ["Viktor", ["MID"]],
  ["Xayah", ["BOT"]], ["Xin Zhao", ["JUNGLE"]], ["Yone", ["MID", "TOP"]], ["Zeri", ["BOT"]],
  ["Zyra", ["SUPPORT", "MID"]],
].map(([name, roles]) => [name, { roles, archetypes: [], threatTags: [], damageType: "AD", attackStyle: "AUTO_ATTACK", recommendedCoreItems: [] }]));

function nextAction(session, championName) {
  const step = session.turn;
  assert.ok(step);
  return {
    actionType: step.action,
    championName,
    ...(step.action === "pick" ? { role: step.role } : {}),
  };
}

test("user action advances the draft and automatically resolves the GameMaster response", () => {
  const session = createSimulatorSession({ userSide: "blue", championCatalog });
  assert.equal(session.cursor, 0);
  const updated = applySimulatorAction(session, nextAction(session, "Ahri"), { championCatalog });
  assert.equal(updated.cursor, 2);
  assert.equal(updated.actions[0].champion, "Ahri");
  assert.equal(updated.actions[1].side, "red");
  assert.equal(updated.actions[1].type, "ban");
});

test("GameMaster responses follow the prescribed sequence during the opening six user actions", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  for (let userActions = 0; userActions < 6; userActions += 1) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  assert.equal(session.actions.length, 13);
  assert.deepEqual(session.actions.map((action) => [action.step, action.side, action.type]),
    DRAFT_SEQUENCE.slice(0, 13).map(({ step, side, action }) => [step, side, action]));
  assert.equal(session.actions.filter((action) => action.side === "blue").length, 6);
});

test("a banned champion cannot be picked and the rejection leaves the session unchanged", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  session = applySimulatorAction(session, nextAction(session, "Ahri"), { championCatalog });
  while (session.cursor < 6) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  const before = session.cursor;
  assert.throws(
    () => applySimulatorAction(session, { actionType: "pick", championName: "Ahri", role: "TOP" }, { championCatalog }),
    /unavailable/,
  );
  assert.equal(session.cursor, before);
});

test("the user can swap role assignments between locked picks", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  for (let bans = 0; bans < 3; bans += 1) {
    const championName = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, championName), { championCatalog });
  }
  const availableNames = () => Object.keys(championCatalog).filter((name) => (
    !session.actions.some((action) => action.champion === name)
  ));
  const topPick = availableNames().find((name) => championCatalog[name].roles.includes("TOP"));
  session = applySimulatorAction(session, { ...nextAction(session, topPick), role: "TOP" }, { championCatalog });
  const botPick = availableNames().find((name) => championCatalog[name].roles.includes("BOT"));
  session = applySimulatorAction(session, { ...nextAction(session, botPick), role: "BOT" }, { championCatalog });
  session = applySimulatorAction(session, { actionType: "role", championName: topPick, role: "BOT" }, { championCatalog });
  assert.equal(session.actions.find((action) => action.champion === topPick).role, "BOT");
  assert.equal(session.actions.find((action) => action.champion === botPick).role, "TOP");
});

test("a complete draft finishes after exactly twenty sequence actions and survives token restoration", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  while (!session.finished) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    assert.ok(candidate, "test roster should contain enough unique champions");
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  assert.equal(session.cursor, 20);
  const restored = restoreSimulatorSession(session.sessionId, championCatalog);
  assert.equal(restored.finished, true);
  assert.equal(restored.actions.length, 20);
});

test("GameMaster mode resolves its scheduled turns and labels the partner explicitly", () => {
  const session = createSimulatorSession({ userSide: "red", mode: "gamemaster", championCatalog });
  assert.equal(session.mode, "gamemaster");
  assert.equal(session.gameMasterSide, "blue");
  assert.equal(session.cursor, 1);
  assert.equal(session.actions[0].side, "blue");
  assert.equal(toPublicSimulatorSession(session, championCatalog).modeLabel, "GameMaster");
  const restored = restoreSimulatorSession(session.sessionId, championCatalog);
  assert.equal(restored.mode, "gamemaster");
  assert.equal(restored.gameMasterSide, "blue");
});

test("Manual Draftpick mode records one exact scheduled action without automatic turns", () => {
  let session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog });
  assert.equal(session.cursor, 0);
  assert.equal(toPublicSimulatorSession(session, championCatalog).modeLabel, "Manual Draftpick");
  assert.throws(
    () => applySimulatorAction(session, { actionType: "ban", championName: "Ahri", side: "red" }, { championCatalog }),
    /out of turn|Blue.*turn/i,
  );
  session = applySimulatorAction(session, { actionType: "ban", championName: "Ahri", side: "blue" }, { championCatalog });
  assert.equal(session.cursor, 1);
  assert.equal(session.actions.length, 1);
  assert.equal(session.turn.side, "red");
  session = applySimulatorAction(session, { actionType: "ban", championName: "Aatrox", side: "red" }, { championCatalog });
  assert.equal(session.cursor, 2);
  assert.deepEqual(session.actions.map(({ side }) => side), ["blue", "red"]);
  const restored = restoreSimulatorSession(session.sessionId, championCatalog);
  assert.equal(restored.mode, "manual");
  assert.equal(restored.cursor, 2);
});

test("Manual Draftpick mode rejects duplicate champions and duplicate role assignment", () => {
  let session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog });
  for (const [index, champion] of ["Ahri", "Aatrox", "Alistar", "Aphelios", "Ashe", "Azir"].entries()) {
    const step = session.turn;
    session = applySimulatorAction(session, {
      actionType: step.action,
      championName: champion,
      side: step.side,
      ...(step.role ? { role: step.role } : {}),
    }, { championCatalog });
    assert.equal(session.actions[index].step, index);
  }
  session = applySimulatorAction(session, { actionType: "pick", championName: "Bard", side: "blue", role: "TOP" }, { championCatalog });
  assert.throws(
    () => applySimulatorAction(session, { actionType: "pick", championName: "Braum", side: "blue", role: "JUNGLE" }, { championCatalog }),
    /out of turn/i,
  );
  session = applySimulatorAction(session, { actionType: "pick", championName: "Braum", side: "red", role: "JUNGLE" }, { championCatalog });
  session = applySimulatorAction(session, { actionType: "pick", championName: "Caitlyn", side: "red", role: "MID" }, { championCatalog });
  assert.throws(
    () => applySimulatorAction(session, { actionType: "pick", championName: "Camille", side: "blue", role: "TOP" }, { championCatalog }),
    /already filled/,
  );
  assert.throws(
    () => applySimulatorAction(session, { actionType: "pick", championName: "Ahri", side: "blue", role: "BOT" }, { championCatalog }),
    /unavailable/,
  );
});

test("post-draft percentages are finite and within [0, 100], absent before completion, and deterministic", () => {
  let session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog });
  assert.deepEqual(buildPostDraftAnalysis(session, championCatalog, {}), { finished: false });
  while (!session.finished) {
    const step = session.turn;
    const champion = Object.keys(championCatalog).find((name) => !session.actions.some((action) => action.champion === name));
    session = applySimulatorAction(session, {
      actionType: step.action,
      championName: champion,
      side: step.side,
      ...(step.role ? { role: step.role } : {}),
    }, { championCatalog });
  }
  const first = buildPostDraftAnalysis(session, championCatalog, {});
  const second = buildPostDraftAnalysis(session, championCatalog, {});
  assert.deepEqual(first, second);
  assert.equal(first.finished, true);
  for (const metric of ["draftWinPct", "fullItemWinPct", "gankingWinPct"]) {
    assert.equal(Number.isFinite(first[metric]), true);
    assert.ok(first[metric] >= 0 && first[metric] <= 100);
  }
  assert.ok(first.tipsAndTricks.length > 0);
  assert.ok(first.gameAnalysis.length > 0);
  assert.ok(first.coachesCorner.draftMessages.length > 0);
  assert.ok(first.coachesCorner.itemAdvice.length > 0);
  assert.ok(first.coachesCorner.gankingGuide.length > 0);
  assert.ok(first.coachesCorner.enemyDraftCounterplay.length > 0);
  assert.ok(first.coachesCorner.minionMonsterGuide.minions.length > 0);
  assert.ok(first.coachesCorner.minionMonsterGuide.monsters.length > 0);
  assert.ok(first.coachesCorner.gameplayEscort.alternative.length > 0);
  assert.ok(first.coachesCorner.gameplayEscort.itemContext.includes("actual purchases and timing are unavailable"));
  assert.ok(first.coachesCorner.gameplayEscort.stateBoundary.length > 0);
  assert.ok(first.methodology.length > 0);
  assert.ok(first.limitations.length > 0);
  assert.match(first.methodology, /threat.*team-synergy/i);
  for (const factor of ["roleCoverage", "frontlineCoverage", "engageSetup", "damageBalance", "laneCounter", "threatFit", "archetypeSynergy", "roleWeightedCounterFit"]) {
    assert.ok(first.projectionsBySide.blue.draftFactors[factor] >= 0);
    assert.ok(first.projectionsBySide.blue.draftFactors[factor] <= 1);
  }
  for (const factor of ["coreCoverage", "scalingFit", "enemyThreatCoverage", "teamSynergyCoverage", "buildCoherence"]) {
    assert.ok(first.projectionsBySide.blue.itemFactors[factor] >= 0);
    assert.ok(first.projectionsBySide.blue.itemFactors[factor] <= 1);
  }
  const fallback = buildPostDraftAnalysis(session, {}, {}, { itemCatalogAvailable: false });
  assert.equal(fallback.dataLimitations.itemCatalogAvailable, false);
  assert.ok(fallback.limitations.some((limitation) => /Uncurated champion metadata/.test(limitation)));
  assert.ok(Number.isFinite(fallback.draftWinPct));
});
function tamperedToken(session, mutate) {
  const state = JSON.parse(Buffer.from(session.sessionId, "base64url").toString("utf8"));
  mutate(state);
  return Buffer.from(JSON.stringify(state)).toString("base64url");
}

function draftWithFirstPick() {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  while (!session.actions.some((action) => action.type === "pick")) {
    const candidate = Object.keys(championCatalog).find((name) => !session.actions.some((action) => action.champion === name));
    assert.ok(candidate, "test roster should contain enough unique champions");
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  return session;
}

test("Fearless hard token rejects a pick that was used in previous games on either side", () => {
  const session = draftWithFirstPick();
  const pick = session.actions.find((action) => action.type === "pick");
  const token = tamperedToken(session, (state) => {
    state.fearlessMode = "hard";
    state.previousGames = [{ picks: [{ side: "red", champion: pick.champion }] }];
  });
  assert.throws(() => restoreSimulatorSession(token, championCatalog), /locked by Fearless history/);
});

test("Fearless soft token rejects a pick only when the same side used the champion before", () => {
  const session = draftWithFirstPick();
  const pick = session.actions.find((action) => action.type === "pick");
  const sameSide = tamperedToken(session, (state) => {
    state.fearlessMode = "soft";
    state.previousGames = [{ picks: [{ side: pick.side, champion: pick.champion }] }];
  });
  assert.throws(() => restoreSimulatorSession(sameSide, championCatalog), /locked by Fearless history/);
  const otherSide = tamperedToken(session, (state) => {
    state.fearlessMode = "soft";
    state.previousGames = [{ picks: [{ side: pick.side === "blue" ? "red" : "blue", champion: pick.champion }] }];
  });
  const restored = restoreSimulatorSession(otherSide, championCatalog);
  assert.equal(restored.actions.find((action) => action.type === "pick").champion, pick.champion);
});

test("Fearless token validation also rejects a ban of a champion locked by previous games", () => {
  const session = draftWithFirstPick();
  const ban = session.actions.find((action) => action.type === "ban");
  const hardToken = tamperedToken(session, (state) => {
    state.fearlessMode = "hard";
    state.previousGames = [{ picks: [{ side: "red", champion: ban.champion }] }];
  });
  assert.throws(() => restoreSimulatorSession(hardToken, championCatalog), /locked by Fearless history/);
  const softSameSide = tamperedToken(session, (state) => {
    state.fearlessMode = "soft";
    state.previousGames = [{ picks: [{ side: ban.side, champion: ban.champion }] }];
  });
  assert.throws(() => restoreSimulatorSession(softSameSide, championCatalog), /locked by Fearless history/);
  const softOtherSide = tamperedToken(session, (state) => {
    state.fearlessMode = "soft";
    state.previousGames = [{ picks: [{ side: ban.side === "blue" ? "red" : "blue", champion: ban.champion }] }];
  });
  const restored = restoreSimulatorSession(softOtherSide, championCatalog);
  assert.equal(restored.actions.find((action) => action.type === "ban" && action.champion === ban.champion).champion, ban.champion);
});

test("Fearless token validation rejects extra action properties and unknown controllers", () => {
  const session = draftWithFirstPick();
  const injected = tamperedToken(session, (state) => {
    state.actions[0].injected = "<img src=x onerror=alert(1)>";
  });
  assert.throws(() => restoreSimulatorSession(injected, championCatalog), /malformed/);
  const invalidController = tamperedToken(session, (state) => {
    state.actions[0].controller = "Hacker";
  });
  assert.throws(() => restoreSimulatorSession(invalidController, championCatalog), /invalid sequence action/);
});
