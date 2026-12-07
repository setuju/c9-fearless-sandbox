import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { loadDataset, normalizeDataset } from "../src/data.mjs";
import { createSandboxServer } from "../src/server.mjs";
import { createSession, restoreSession, scoreForecast, submitForecast, toPublicSession } from "../src/session.mjs";

const fixturePath = new URL("../src/fixture.json", import.meta.url);
const dataset = await loadDataset(fixturePath);
const multiFixturePath = new URL("../src/fixture-multi.json", import.meta.url);
const multiDataset = await loadDataset(multiFixturePath);

test("snapshot normalization retains the three ordered draft sequences", () => {
  assert.equal(dataset.seriesId, "2754338");
  assert.deepEqual(dataset.games.map((game) => game.number), [1, 2, 3]);
  assert.equal(dataset.games[0].actions.length, 20);
  assert.deepEqual(dataset.games[0].actions.slice(0, 2).map((action) => action.slot), [1, 2]);
});

test("multi-series normalization accepts team IDs and normalized scenario games", () => {
  assert.equal(multiDataset.seriesId, "2765819");
  assert.equal(multiDataset.teams.length, 2);
  assert.deepEqual(multiDataset.games.map((game) => game.number), [1, 2]);
  assert.equal(multiDataset.games[0].actions.length, 20);
  assert.equal(Object.keys(multiDataset.championRoles).length > 0, true);
});

test("session derives the coach as the team opposite the profiled hidden opponent", () => {
  const session = createSession(multiDataset, 1);
  assert.equal(session.hiddenTeamId, multiDataset.profile.teamId);
  assert.notEqual(session.coachTeamId, multiDataset.profile.teamId);
  const publicSession = toPublicSession(session);
  assert.equal(publicSession.hiddenTeamId, multiDataset.profile.teamId);
  assert.deepEqual(Object.keys(publicSession.draftState).sort(), [
    "composition",
    "isAvailable",
    "remainingBans",
    "remainingPicks",
    "roleFilled",
    "teamItemsReady",
  ]);
  assert.equal(publicSession.draftState.teamItemsReady, false);
});

test("session rejects an explicit coach team that is the profiled opponent", () => {
  assert.throws(
    () => createSession(multiDataset, 1, { coachTeamId: multiDataset.profile.teamId }),
    /cannot be the profiled opponent/,
  );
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
  const session = createSession(dataset, 1, { coachTeamId: dataset.teams[0] });
  const before = toPublicSession(session);

  assert.equal(before.turn.slot, 2);
  const tokenState = JSON.parse(Buffer.from(before.sessionId, "base64url").toString("utf8"));
  assert.equal(tokenState.version, 2);
  assert.equal(tokenState.coachTeamId, session.coachTeamId);
  assert.equal("coachSide" in tokenState, false);
  assert.equal(before.events[0].character, "Ashe");
  assert.doesNotMatch(JSON.stringify(before), /Kalista/);

  const restored = restoreSession(dataset, before.sessionId);
  const after = submitForecast(restored, { type: "ban", character: "Kalista" });
  assert.equal(after.lastReveal.actual.character, "Kalista");
  assert.equal(after.lastReveal.score.total, 100);
  assert.equal(after.turn.slot, 4);
  assert.equal(after.lastReveal.detailed.total, 100);
  assert.deepEqual(after.lastReveal.detailed.components, {
    action: 1,
    role: 1,
    archetype: 1,
    slot: 1,
  });
  assert.equal(after.lastReveal.detailed.coverage, 1);
  assert.deepEqual(after.lastReveal.detailed.missing, []);
  assert.doesNotMatch(JSON.stringify(after), /Rumble/);
  const restoredAfter = restoreSession(dataset, after.sessionId);
  assert.equal(restoredAfter.attempts.length, 1);
  assert.deepEqual(restoredAfter.attempts[0].detailed, after.attempts[0].detailed);
});

test("detailed score renormalizes when champion role data is absent", () => {
  const session = createSession({ ...dataset, championRoles: {} }, 1, { coachTeamId: dataset.teams[0] });
  const start = toPublicSession(session);
  const after = submitForecast(session, { type: "ban", character: "Kalista" });

  assert.deepEqual(after.lastReveal.score, {
    actionTypeMatch: true,
    characterMatch: true,
    actionTypePoints: 50,
    characterPoints: 50,
    total: 100,
  });
  assert.deepEqual(after.lastReveal.detailed.components, {
    action: 1,
    role: null,
    archetype: null,
    slot: 1,
  });
  assert.equal(after.lastReveal.detailed.coverage, 0.4);
  assert.equal(after.lastReveal.detailed.total, 100);
  assert.deepEqual(after.lastReveal.detailed.missing, ["role", "archetype"]);
  assert.equal(start.turn.slot, 2);
});

test("a run forecasts only the other side and completes with a bounded average", () => {
  const session = createSession(dataset, 1, { coachTeamId: dataset.teams[0] });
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
  server = createSandboxServer(multiDataset);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("HTTP routes serve the hub and working draft pages while the API keeps opponent actions hidden", async () => {
  const pageExpectations = [
    ["/", /Fearless Draft<br><span>Coaching Platform/],
    ["/index.html", /Fearless Draft<br><span>Coaching Platform/],
    ["/story", /id="story-title">Built with JetBrains AI: <span>The Story of Sky's The Limit\./],
    ["/simulator", /id="play-blue"/],
    ["/simulator.html", /id="play-blue"/],
    ["/scenario", /id="scenario-game-select"/],
    ["/teams", /id="teams-title">Team Intelligence/],
    ["/history", /Open Scenario Setup/],
    ["/replay", /id="grid-replay-title">Historical game reconstruction/],
    ["/license", /<html/],
    ["/privacy", /<html/],
    ["/terms", /<html/],
    ["/how-to-use", /<html/],
    ["/credits", /<html/],
    ["/contact", /<html/],
  ];
  for (const [path, expectedContent] of pageExpectations) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should resolve`);
    assert.match(response.headers.get("Content-Type") ?? "", /text\/html/);
    assert.match(await response.text(), expectedContent);
  }

  const scenarioScriptResponse = await fetch(`${baseUrl}/scenario.js`);
  assert.equal(scenarioScriptResponse.status, 200);
  assert.match(scenarioScriptResponse.headers.get("Content-Type") ?? "", /javascript/);
  assert.match(await scenarioScriptResponse.text(), /scenario=\$\{encodeURIComponent\(scenario\)\}/);

  const storyAssetExpectations = [
    ["/story.js", /javascript/],
    ["/story.css", /text\/css/],
    ["/story-guidelines.txt", /text\/plain/],
    ["/replay-charts.mjs", /javascript/],
    ["/replay-playback.mjs", /javascript/],
    ["/story-charts.mjs", /javascript/],
  ];
  for (const [path, contentType] of storyAssetExpectations) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should resolve`);
    assert.match(response.headers.get("Content-Type") ?? "", contentType);
  }

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);
  assert.equal(healthResponse.headers.get("Content-Type"), "application/json; charset=utf-8");
  assert.equal(healthResponse.headers.get("Cache-Control"), "no-store");
  assert.equal(healthResponse.headers.get("X-Content-Type-Options"), "nosniff");
  const health = await healthResponse.json();
  assert.equal(health.status, "ok");
  assert.equal(new Date(health.timestamp).toISOString(), health.timestamp);

  const teamResponse = await fetch(`${baseUrl}/api/teams`);
  assert.equal(teamResponse.status, 200);
  const teamIndex = await teamResponse.json();
  assert.deepEqual(teamIndex.teams.map((team) => team.name), ["Karmine Corp", "Cloud9 Kia"]);
  assert.equal("events" in teamIndex, false);

  const gamesResponse = await fetch(`${baseUrl}/api/games`);
  const games = await gamesResponse.json();
  assert.equal(games.gameCount, 2);
  assert.equal("actions" in games, false);

  const startResponse = await fetch(`${baseUrl}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameNumber: 1 }),
  });
  const start = await startResponse.json();
  assert.equal(start.hiddenTeamId, multiDataset.profile.teamId);
  const actual = multiDataset.games[0].actions.find((action) => action.slot === start.turn.slot);
  assert.ok(actual);
  assert.equal(JSON.stringify(start).includes(actual.character), false);

  const unavailableScenarioResponse = await fetch(`${baseUrl}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameNumber: 99 }),
  });
  assert.equal(unavailableScenarioResponse.status, 400);
  assert.match((await unavailableScenarioResponse.json()).error, /game/i);

  const forecastResponse = await fetch(`${baseUrl}/api/forecast`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: start.sessionId, type: actual.type, character: actual.character }),
  });
  const reveal = await forecastResponse.json();
  assert.equal(reveal.lastReveal.actual.character, actual.character);
  assert.equal(reveal.lastReveal.score.total, 100);
});