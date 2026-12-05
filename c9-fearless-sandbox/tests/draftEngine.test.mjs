import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { DRAFT_SEQUENCE, SIMULATOR_PICK_POOL } from "../src/draftEngine.mjs";

const require = createRequire(import.meta.url);
const championProfiles = require("../src/champion-roles.json").champions;

test("tournament draft sequence contains the correct phase lengths and side order", () => {
  assert.equal(DRAFT_SEQUENCE.length, 20);
  assert.equal(DRAFT_SEQUENCE.filter((step) => step.phase === "ban1").length, 6);
  assert.equal(DRAFT_SEQUENCE.filter((step) => step.phase === "pick1").length, 6);
  assert.equal(DRAFT_SEQUENCE.filter((step) => step.phase === "ban2").length, 4);
  assert.equal(DRAFT_SEQUENCE.filter((step) => step.phase === "pick2").length, 4);
  assert.deepEqual(DRAFT_SEQUENCE.slice(0, 6).map(({ side }) => side), ["blue", "red", "blue", "red", "blue", "red"]);
  assert.deepEqual(DRAFT_SEQUENCE.slice(12, 16).map(({ side }) => side), ["red", "blue", "red", "blue"]);
});

test("tournament pick phases preserve the blue and red double-pick order", () => {
  assert.deepEqual(
    DRAFT_SEQUENCE.slice(6, 12).map(({ side, role }) => [side, role]),
    [["blue", "TOP"], ["red", "JUNGLE"], ["red", "MID"], ["blue", "BOT"], ["blue", "SUPPORT"], ["red", "BOT"]],
  );
  assert.deepEqual(
    DRAFT_SEQUENCE.slice(16).map(({ side, role }) => [side, role]),
    [["red", "TOP"], ["blue", "JUNGLE"], ["blue", "MID"], ["red", "SUPPORT"]],
  );
});

test("simulator pick pool is limited to 60 mapped champions with bounded qualitative counters", () => {
  assert.equal(SIMULATOR_PICK_POOL.length, 60);
  assert.equal(new Set(SIMULATOR_PICK_POOL).size, 60);
  for (const name of SIMULATOR_PICK_POOL) {
    const profile = championProfiles[name];
    assert.ok(profile, `${name} has a champion profile`);
    assert.ok(Array.isArray(profile.laneOpponentSoftCounters));
    assert.ok(Array.isArray(profile.laneOpponentHardCounters));
    assert.ok(profile.laneOpponentSoftCounters.length <= 5);
    assert.ok(profile.laneOpponentHardCounters.length <= 5);
  }
});