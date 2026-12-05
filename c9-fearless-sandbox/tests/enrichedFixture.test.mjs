import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const fixturePath = new URL("../src/fixture-multi.json", import.meta.url);
const builderPath = new URL("../../scripts/build-multi-series-fixture.ts", import.meta.url);
const fixtureText = readFileSync(fixturePath, "utf8");
const fixture = JSON.parse(fixtureText);

test("enriched profile fixture has positioned combat, ten inventories, and sampled tracks", () => {
  assert.ok(statSync(fixturePath).size < 500 * 1024);
  assert.equal(fixture.profile.games.length, 8);
  const game = fixture.profile.games.find((candidate) => candidate.kills.length >= 5
    && candidate.kills.every((kill) => kill.killerPos && kill.victimPos)
    && candidate.finalInventory.length === 10
    && candidate.positionTracks.length > 0);

  assert.ok(game, "expected at least one complete enriched profile game");
  assert.equal(game.picks.length, 10);
  assert.ok(game.kills.length >= 5);
  assert.equal(game.finalInventory.length, 10);
  assert.ok(game.positionTracks.length > 0);
  assert.ok(game.objectives.length > 0);
  assert.ok(game.finalInventory.every((player) => Array.isArray(player.itemIds) && Array.isArray(player.itemNames)));
});

test("fixture builder streams compressed feeds instead of reading them as whole files", () => {
  const source = readFileSync(builderPath, "utf8");
  assert.match(source, /createReadStream\(feedPath\)/);
  assert.doesNotMatch(source, /readFile\([^\n]*\.zst/);
});