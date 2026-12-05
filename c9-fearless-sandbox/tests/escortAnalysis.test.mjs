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

const roles = { champions: Object.fromEntries(comp.map((pick) => [pick.champion, { roles: [pick.role] }])) };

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
  assert.equal(result.sampleSize, 0);
  assert.ok(result.fallbackReason);
});