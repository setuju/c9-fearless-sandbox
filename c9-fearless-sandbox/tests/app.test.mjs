import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { loadDataset, normalizeDataset } from "../src/data.mjs";
import { createSandboxServer } from "../src/server.mjs";
import { createSession, restoreSession, scoreForecast, submitForecast, toPublicSession } from "../src/session.mjs";

const fixturePath = new URL("../src/fixture.json", import.meta.url);
const dataset = await loadDataset(fixturePath);

test("snapshot normalization retains the three ordered draft sequences", () => {
  assert.equal(dataset.seriesId, "2754338");
  assert.deepEqual(dataset.games.map((game) => game.number), [1, 2, 3]);
  assert.equal(dataset.games[0].actions.length, 20);
  assert.deepEqual(dataset.games[0].actions.slice(0, 2).map((action) => action.slot), [1, 2]);
});

test("invalid team and action data are rejected", () => {
  assert.throws(() => normalizeDataset({ teams: [], games: [] }), /exactly two distinct teams/);
  assert.throws(() => normalizeDataset({
    teams: [{ id: "a" }, { id: "b" }],
    games: [{ sequenceNumber: 1, draftActions: [{ sequenceNumber: 1, type: "trade" }] }],
  }), /invalid draft action/);
});

test("forecast scoring is deterministic, case-insensitive, and component-auditable", () => {
  assert.deepEqual(scoreForecast(
    { type: "ban", character: "Kalista" },
    { type: "BAN", character: " kalista " },
  ), {
    actionTypeMatch: true,
    characterMatch: true,
    actionTypePoints: 50,
    characterPoints: 50,
    total: 100,
  });
  assert.equal(scoreForecast(
    { type: "ban", character: "Kalista" },
    { type: "pick", character: "Ashe" },
  ).total, 0);
});

test("the upcoming opponent action is absent until the forecast is submitted", () => {
  const session = createSession(dataset, 1, 1);
  const before = toPublicSession(session);

  assert.equal(before.turn.slot, 2);
  assert.equal(before.events[0].character, "Ashe");
  assert.doesNotMatch(JSON.stringify(before), /Kalista/);

  const restored = restoreSession(dataset, before.sessionId);
  const after = submitForecast(restored, { type: "ban", character: "Kalista" });
  assert.equal(after.lastReveal.actual.character, "Kalista");
  assert.equal(after.lastReveal.score.total, 100);
  assert.equal(after.turn.slot, 4);
  assert.doesNotMatch(JSON.stringify(after), /Rumble/);
  assert.equal(restoreSession(dataset, after.sessionId).attempts.length, 1);
});

test("a run forecasts only the other side and completes with a bounded average", () => {
  const session = createSession(dataset, 1, 1, "completion-test");
  let state = toPublicSession(session);
  while (!state.finished) {
    state = submitForecast(session, { type: "ban", character: "not the recorded character" });
  }

  assert.equal(state.score.completed, 10);
  assert.equal(state.opponentTurns, 10);
  assert.ok(state.score.value >= 0 && state.score.value <= 100);
  assert.equal(state.turn, null);
});

let server;
let baseUrl;

before(async () => {
  server = createSandboxServer(dataset);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("HTTP API keeps the current opponent action server-side until commit", async () => {
  const gamesResponse = await fetch(`${baseUrl}/api/games`);
  const games = await gamesResponse.json();
  assert.equal(games.gameCount, 3);
  assert.equal(JSON.stringify(games).includes("Kalista"), false);

  const startResponse = await fetch(`${baseUrl}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameNumber: 1, coachSide: 1 }),
  });
  const start = await startResponse.json();
  assert.equal(start.turn.slot, 2);
  assert.equal(JSON.stringify(start).includes("Kalista"), false);

  const forecastResponse = await fetch(`${baseUrl}/api/forecast`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: start.sessionId, type: "ban", character: "Kalista" }),
  });
  const reveal = await forecastResponse.json();
  assert.equal(reveal.lastReveal.actual.character, "Kalista");
  assert.equal(reveal.lastReveal.score.total, 100);
});