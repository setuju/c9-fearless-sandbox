import assert from "node:assert/strict";
import { test } from "node:test";
import { loadDataset } from "../src/data.mjs";
import { calculateDraftState } from "../src/draftState.mjs";
import { createSession, submitForecast, toPublicSession } from "../src/session.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

test("draft state reflects prior Fearless picks and never leaks the current hidden action", () => {
  const session = createSession(dataset, 1);
  const state = calculateDraftState(session);
  const hidden = session.actions[session.cursor];

  assert.notEqual(state.isAvailable[hidden.character], false);
  assert.equal(toPublicSession(session).events.some((event) => event.slot === hidden.slot), false);
  assert.deepEqual(state.remainingPicks, { blue: 5, red: 5 });
  assert.deepEqual(state.remainingBans, { blue: 5, red: 5 });

  const secondGame = createSession(dataset, 2);
  const previousPicks = dataset.games[0].actions
    .filter((action) => action.type === "pick")
    .map((action) => action.character);
  const secondState = calculateDraftState(secondGame);
  for (const champion of previousPicks) assert.equal(secondState.isAvailable[champion], false);
});

test("draft state updates availability, counts, role occupancy, and composition after revealed picks", () => {
  const session = createSession(dataset, 1);
  let state = toPublicSession(session);
  const revealedPicks = [];

  while (revealedPicks.length < 3) {
    const actual = session.actions[session.cursor];
    state = submitForecast(session, { type: actual.type, character: actual.character });
    if (actual.type === "pick" && actual.side === "blue") revealedPicks.push(actual);
  }

  const draft = state.draftState;
  assert.equal(draft.isAvailable[revealedPicks[0].character], false);
  assert.equal(draft.remainingPicks.blue, 2);
  for (const pick of revealedPicks) {
    const roles = dataset.championRoles[pick.character]?.roles ?? [];
    if (roles.length === 1) assert.equal(draft.roleFilled.blue[roles[0]], true);
    if (roles.length > 1) assert.equal(roles.some((role) => draft.roleFilled.blue[role]), false);
  }
  assert.ok(draft.composition.blue.frontlineCount >= 0);
  assert.ok(draft.composition.blue.engageCount >= 0);
  assert.ok(draft.composition.blue.apRatio >= 0 && draft.composition.blue.apRatio <= 1);
  assert.ok(draft.composition.blue.adRatio >= 0 && draft.composition.blue.adRatio <= 1);
  assert.equal("actions" in draft, false);
});

test("flex champions stay unassigned when the fixture has no lane data", () => {
  const session = createSession(dataset, 1);
  session.actions = [{ slot: 7, type: "pick", drafterId: dataset.teams[0], character: "Poppy", side: "blue" }];
  session.cursor = 1;
  session.allGames = [];

  const state = calculateDraftState(session);
  assert.equal(state.roleFilled.blue.TOP, false);
  assert.equal(state.roleFilled.blue.JUNGLE, false);
});