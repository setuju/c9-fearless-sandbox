import assert from "node:assert/strict";
import { test } from "node:test";
import gamesFunction from "../api/games.mjs";
import sessionsFunction from "../api/sessions.mjs";
import forecastFunction from "../api/forecast.mjs";

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("Vercel functions keep each upcoming action hidden across stateless requests", async () => {
  const gamesResponse = await gamesFunction.fetch(new Request("https://example.test/api/games"));
  assert.equal(gamesResponse.status, 200);
  const games = await gamesResponse.json();
  assert.equal(games.gameCount, 3);

  const startResponse = await sessionsFunction.fetch(post("https://example.test/api/sessions", {
    gameNumber: 1,
    coachSide: 1,
  }));
  assert.equal(startResponse.status, 201);
  const start = await startResponse.json();
  assert.equal(start.turn.slot, 2);
  assert.doesNotMatch(JSON.stringify(start), /Kalista/);

  const revealResponse = await forecastFunction.fetch(post("https://example.test/api/forecast", {
    sessionId: start.sessionId,
    type: "ban",
    character: "Kalista",
  }));
  assert.equal(revealResponse.status, 200);
  const reveal = await revealResponse.json();
  assert.equal(reveal.lastReveal.actual.character, "Kalista");
  assert.equal(reveal.lastReveal.score.total, 100);
  assert.equal(reveal.turn.slot, 4);
  assert.doesNotMatch(JSON.stringify(reveal), /Rumble/);

  const nextResponse = await forecastFunction.fetch(post("https://example.test/api/forecast", {
    sessionId: reveal.sessionId,
    type: "pick",
    character: "Rumble",
  }));
  const next = await nextResponse.json();
  assert.equal(next.lastReveal.actual.character, "Rumble");
  assert.equal(next.score.completed, 2);
});