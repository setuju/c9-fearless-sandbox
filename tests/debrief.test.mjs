import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadDataset } from "../src/data.mjs";
import { createSession, submitForecast, toPublicSession } from "../src/session.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

test("forecast attempts retain detailed components and the completed debrief covers every call", async () => {
  const session = createSession(dataset, 1);
  const initial = toPublicSession(session);
  const missingNames = new Set(["role", "archetype", "slot"]);

  for (let index = 0; index < 3; index += 1) {
    const response = submitForecast(session, { type: "pick", character: `Training Call ${index + 1}` });
    const detailed = response.lastReveal.detailed;
    assert.ok(detailed.coverage >= 0 && detailed.coverage <= 1);
    assert.ok(detailed.missing.every((name) => missingNames.has(name)));
    assert.equal(typeof detailed.components.action, "number");
    assert.equal(typeof detailed.total, "number");
  }

  while (session.cursor < session.actions.length) {
    submitForecast(session, { type: "ban", character: "Training Call" });
  }

  const completed = toPublicSession(session);
  assert.equal(completed.finished, true);
  assert.equal(completed.attempts.length, initial.opponentTurns);
  assert.equal(completed.attempts.length, completed.score.completed);
  assert.ok(completed.attempts.every((attempt) => attempt.detailed.coverage >= 0 && attempt.detailed.coverage <= 1));

  const app = await readFile(new URL("../public/history.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../public/history.html", import.meta.url), "utf8");
  assert.match(app, /elements\.debriefRows\.replaceChildren\(\.\.\.attempts\.map/);
  assert.match(app, /elements\.debrief\.hidden = !session\?\.finished/);
  assert.match(app, /function renderComponentStack\(detailed\)/);
  assert.match(app, /biggestDivergence = attempts\.reduce/);
  assert.match(html, /Weighted mix/);
  assert.match(html, /Action 25%/);
  assert.match(html, /Role 25%/);
  assert.match(html, /Archetype 35%/);
  assert.match(html, /Replay position 15%/);
  assert.match(html, /Lowest agreement call/);
  assert.match(html, /This is a training proxy, not match-outcome correctness\./);
});