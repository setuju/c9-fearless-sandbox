import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { handleApiRequest } from "../src/api.mjs";
import { loadDataset } from "../src/data.mjs";
import { buildPostDraftAnalysis, projectPartialDraft } from "../src/draftAnalytics.mjs";
import { DRAFT_SEQUENCE, getSimulatorPickProfiles } from "../src/draftEngine.mjs";
import { applySimulatorAction, createSimulatorSession } from "../src/simulatorSession.mjs";

const require = createRequire(import.meta.url);
const championCatalog = getSimulatorPickProfiles(require("../src/champion-roles.json").champions);
const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

function completeDraft() {
  let session = createSimulatorSession({ userSide: "blue", mode: "manual", championCatalog });
  while (!session.finished) {
    const step = session.turn;
    const unavailable = new Set(session.actions.map((action) => action.champion));
    const championName = Object.keys(championCatalog).find((name) => (
      !unavailable.has(name) && (step.action !== "pick" || championCatalog[name].roles.includes(step.role))
    ));
    assert.ok(championName);
    session = applySimulatorAction(session, {
      actionType: step.action,
      championName,
      side: step.side,
      ...(step.role ? { role: step.role } : {}),
    }, { championCatalog, itemCatalog: {} });
  }
  return session;
}

test("empty draft preview has the neutral 50% baseline", () => {
  const preview = projectPartialDraft({ actions: [], userSide: "blue" }, championCatalog, {});
  assert.equal(preview.actionsRecorded, 0);
  assert.equal(preview.liveProjection.draftWinPct, 50);
  assert.equal(preview.liveProjection.fullItemWinPct, null);
  assert.equal(preview.isComplete, false);
});

test("partial ban phase keeps unavailable projections null and labels the result heuristic", () => {
  const actions = DRAFT_SEQUENCE.slice(0, 5).map((step, index) => ({
    step: index,
    side: step.side,
    type: step.action,
    champion: Object.keys(championCatalog)[index],
    role: null,
  }));
  const preview = projectPartialDraft({ actions, userSide: "blue" }, championCatalog, {});
  assert.equal(preview.partial, true);
  assert.equal(preview.actionsRecorded, 5);
  assert.equal(preview.liveProjection.fullItemWinPct, null);
  assert.equal(preview.liveProjection.gankingWinPct, null);
  assert.equal(preview.liveProjection.source, "heuristic");
  assert.equal(preview.liveProjection.note, "Partial projection at action 5 of 20");
});

test("complete preview matches the existing post-draft projection fields", () => {
  const session = completeDraft();
  const expected = buildPostDraftAnalysis(session, championCatalog, {});
  const preview = projectPartialDraft(session, championCatalog, {});
  assert.equal(preview.isComplete, true);
  for (const field of ["draftWinPct", "fullItemWinPct", "gankingWinPct"]) {
    assert.equal(preview.liveProjection[field], expected[field]);
    assert.ok(Number.isFinite(preview.liveProjection[field]));
  }
});

test("partial preview includes a finite coach-intent preview", () => {
  const preview = projectPartialDraft({
    actions: [],
    userSide: "blue",
    coachIntent: { preferredEscort: "MidFirst" },
  }, championCatalog, {});
  assert.equal(Number.isFinite(preview.intentPreview.score), true);
  assert.equal(preview.intentPreview.supported, true);
});

test("preview endpoint returns a safe 400 for a missing session", async () => {
  const response = await handleApiRequest("POST", "/api/simulator/preview", {}, dataset);
  assert.equal(response.status, 400);
  assert.deepEqual(response.payload, { error: "sessionId is required" });
});

test("preview endpoint returns a safe 400 for a malformed session token", async () => {
  const response = await handleApiRequest("POST", "/api/simulator/preview", { sessionId: "not-a-session-token" }, dataset);
  assert.equal(response.status, 400);
  assert.equal(typeof response.payload.error, "string");
});