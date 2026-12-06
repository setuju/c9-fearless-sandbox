import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeEscort } from "../src/escortAnalysis.mjs";

const comp = [
  { champion: "Gnar", role: "TOP" },
  { champion: "Vi", role: "JUNGLE" },
  { champion: "Ahri", role: "MID" },
  { champion: "Jinx", role: "BOT" },
  { champion: "Leona", role: "SUPPORT" },
];

const roles = { champions: Object.fromEntries(comp.map((pick) => [pick.champion, {
  roles: [pick.role],
  archetypes: ["ENGAGE"],
  damageType: "AD",
  attackStyle: "FRONTLINE",
  threatTags: [],
  recommendedCoreItems: [],
}])) };

const itemCatalog = {
  "3001": {
    id: "3001", name: "Abyssal Mask", category: "LEGENDARY", gold: { total: 2400 },
    tags: ["Health", "SpellBlock"], stats: { FlatHPPoolMod: 300, FlatSpellBlock: 50 }, from: [], into: [],
  },
  "3110": {
    id: "3110", name: "Frozen Heart", category: "LEGENDARY", gold: { total: 2500 },
    tags: ["Armor", "Health"], stats: { FlatArmor: 65, FlatHPPoolMod: 0 }, from: [], into: [],
  },
};

function makeGame(number, destination, won = false) {
  const teams = ["profile-team", "other-team"];
  const picks = comp.map((pick, index) => ({
    teamId: teams[0],
    character: pick.champion,
    role: pick.role,
    playerId: pick.role === "SUPPORT" ? `support-${number}` : `player-${number}-${index}`,
  }));
  const tracks = destination === "none" ? [] : [
    { timeSec: 30, playerId: `support-${number}`, x: 13000, y: 2500 },
    destination === "mid"
      ? { timeSec: 120, playerId: `support-${number}`, x: 5000, y: 9000 }
      : { timeSec: 120, playerId: `support-${number}`, x: 3000, y: 9000 },
  ];
  return {
    finished: true,
    sessionValid: true,
    winnerTeamId: won ? teams[0] : teams[1],
    picks,
    positionTracks: tracks,
  };
}

test("escort compares first support routes on draft-matched teams with empirical win rates", () => {
  const games = [
    makeGame(0, "mid", true),
    makeGame(1, "mid", true),
    makeGame(2, "mid", true),
    makeGame(3, "mid", false),
    makeGame(4, "top", true),
    makeGame(5, "top", false),
  ];
  const result = analyzeEscort(comp, "profile-team", { profile: { games } }, null, roles);
  assert.equal(result.recommendation, "MidFirst");
  assert.equal(result.sampleSize, 6);
  assert.equal(result.winRateWhenMidFirst, 3 / 4);
  assert.equal(result.winRateWhenTopFirst, 1 / 2);
  assert.equal(result.source, "empirical");
  assert.match(result.rationale, /descriptive association/);
});

test("escort delegates to draft-only guidance below five samples and when positions are absent", () => {
  const fallback = { recommendation: "Top lane", rationale: "Draft-only top setup." };
  const small = analyzeEscort(comp, "profile-team", {
    profile: { games: Array.from({ length: 4 }, (_, index) => makeGame(index, "mid", index < 2)) },
  }, fallback, roles);
  assert.equal(small.recommendation, "TopFirst");
  assert.equal(small.source, "heuristic");
  assert.equal(small.sampleSize, 4);
  assert.equal(small.fallbackReason, "insufficient_sample");
  assert.equal(small.rationale, fallback.rationale);

  const noPositions = analyzeEscort(comp, "profile-team", {
    profile: { games: [makeGame(0, "none")] },
  }, fallback, roles);
  assert.equal(noPositions.source, "heuristic");
  assert.equal(noPositions.sampleSize, 0);
  assert.equal(noPositions.fallbackReason, "no_position_data");
});

test("escort tolerates incomplete draft context and uncurated champions", () => {
  const result = analyzeEscort([{ champion: "Unknown", role: "SUPPORT" }], null, { profile: { games: [] } });
  assert.equal(result.source, "heuristic");
  assert.equal(result.recommendation, "MidFirst");
  assert.ok(result.fallbackReason);
  assert.equal(result.itemSupport.itemAvailabilityWarning, "item catalog unavailable");
});

test("empirical escort includes item-aware support build summaries and rationale", () => {
  const games = [
    makeGame(0, "mid", true),
    makeGame(1, "mid", true),
    makeGame(2, "mid", false),
    makeGame(3, "top", true),
    makeGame(4, "top", false),
    makeGame(5, "mid", true),
  ];
  const result = analyzeEscort(comp, "profile-team", { profile: { games } }, null, roles, itemCatalog);
  assert.equal(result.itemSupport.source, "heuristic");
  assert.ok(result.itemSupport.midFirst.coreItems.length > 0);
  assert.ok(result.itemSupport.topFirst.coreItems.length > 0);
  assert.match(result.rationale, /Item path/);
  assert.match(result.itemSupport.midFirst.note, /not observed purchase history/);
});

test("escort item context is unavailable when the item catalog is empty", () => {
  const games = Array.from({ length: 5 }, (_, index) => makeGame(index, index % 2 ? "top" : "mid", index < 3));
  const result = analyzeEscort(comp, "profile-team", { profile: { games } }, null, roles, {});
  assert.equal(result.itemSupport.source, "unavailable");
  assert.equal(result.itemSupport.itemAvailabilityWarning, "item catalog unavailable");
  assert.doesNotThrow(() => result.rationale);
});