import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { analyzeGame, analyzeSeries, analyzeWhatIf } from "../src/historyAnalysis.mjs";

const championRoles = { champions: {
  Vi: { roles: ["JUNGLE"], archetypes: ["ENGAGE"], damageType: "AD", threatTags: [] },
  Leona: { roles: ["SUPPORT"], archetypes: ["ENGAGE"], damageType: "AD", threatTags: [] },
  Ahri: { roles: ["MID"], archetypes: ["MAGE"], damageType: "AP", threatTags: [] },
  Gnar: { roles: ["TOP"], archetypes: ["BRUISER"], damageType: "AD", threatTags: [] },
  Jinx: { roles: ["BOT"], archetypes: ["MARKSMAN"], damageType: "AD", threatTags: [] },
  Nautilus: { roles: ["SUPPORT"], archetypes: ["ENGAGE"], damageType: "AP", threatTags: [] },
} };

function baseGame() {
  return {
    gameId: "game-1",
    seriesId: "series-1",
    gameNumber: 1,
    finished: true,
    sessionValid: true,
    eligible: true,
    outcomeVerified: true,
    winnerTeamId: "blue-team",
    teams: [{ id: "blue-team", side: "blue" }, { id: "red-team", side: "red" }],
    picks: [
      { teamId: "blue-team", playerId: "blue-jungle", character: "Vi", role: "JUNGLE" },
      { teamId: "blue-team", playerId: "blue-support", character: "Leona", role: "SUPPORT" },
      { teamId: "red-team", playerId: "red-mid", character: "Ahri", role: "MID" },
      { teamId: "red-team", playerId: "red-top", character: "Gnar", role: "TOP" },
      { teamId: "red-team", playerId: "red-bot", character: "Jinx", role: "BOT" },
    ],
    kills: [],
    objectives: [],
    structures: [],
    positionTracks: [{ timeSec: 200, playerId: "blue-support", teamId: "blue-team", x: 5500, y: 9000 }],
    finalInventory: [],
  };
}

test("game analysis identifies early deaths and low-confidence inventory gaps with one remediation each", () => {
  const game = baseGame();
  game.kills = [{
    timeSec: 300,
    killerId: "blue-jungle",
    killerTeamId: "blue-team",
    killerPos: { x: 1000, y: 1000 },
    victimId: "red-mid",
    victimTeamId: "red-team",
    victimPos: { x: 1100, y: 1000 },
    distanceUnits: 100,
  }];
  game.finalInventory = [{ playerId: "red-mid", teamId: "red-team", itemIds: ["item-a", "item-b"] }];
  const result = analyzeGame(game, championRoles);
  assert.equal(result.winnerSide, "blue");
  assert.deepEqual(result.mistakes.map((mistake) => mistake.type), ["early_death", "item_spike_missed"]);
  assert.equal(result.mistakes[0].confidence, "high");
  assert.equal(result.mistakes[1].confidence, "low");
  assert.equal(result.recommendImprovements.length, result.mistakes.length);
  assert.ok(result.recommendImprovements.every(Boolean));
});

test("no-kill and no-position games remain empty and expose skipped evidence rules", () => {
  const result = analyzeGame({ ...baseGame(), positionTracks: [], kills: [] }, championRoles);
  assert.equal(result.dataAvailability.positions, false);
  assert.deepEqual(result.mistakes, []);
  assert.deepEqual(result.winCauses, []);
  assert.deepEqual(result.recommendImprovements, []);
  assert.ok(result.skippedRules.some((rule) => rule.rule === "objective_lost_uncontested" && rule.skipped === "no_position_data"));
  assert.ok(result.skippedRules.some((rule) => rule.rule === "turret_plate_lost_alone" && rule.skipped === "no_position_data"));
});

test("duplicate kill events within the same second are deduplicated before mistake analysis", () => {
  const game = baseGame();
  const kill = {
    timeSec: 300.1,
    killerId: "blue-jungle",
    killerTeamId: "blue-team",
    victimId: "red-mid",
    victimTeamId: "red-team",
    distanceUnits: 100,
  };
  game.kills = [kill, { ...kill, timeSec: 300.9 }];
  const result = analyzeGame(game, championRoles);
  assert.equal(result.evidence.rawKillCount, 2);
  assert.equal(result.evidence.deduplicatedKillCount, 1);
  assert.equal(result.mistakes.filter((mistake) => mistake.type === "early_death").length, 1);
});

test("verified win causes preserve raw gank evidence while capping display count", () => {
  const game = baseGame();
  game.kills = Array.from({ length: 7 }, (_, index) => ({
    timeSec: 900 + index * 30,
    killerId: index % 2 ? "blue-support" : "blue-jungle",
    killerTeamId: "blue-team",
    killerPos: { x: 100, y: 100 },
    victimId: "red-mid",
    victimTeamId: "red-team",
    victimPos: { x: 200, y: 100 },
    distanceUnits: 100,
  }));
  game.objectives = [
    { type: "player-completed-slayVoidGrub", timeSec: 700, teamId: "blue-team" },
    { type: "player-completed-slayRiftHerald", timeSec: 1200, teamId: "blue-team" },
    { type: "player-completed-slayInfernalDrake", timeSec: 1000, teamId: "blue-team" },
    { type: "player-completed-slayCloudDrake", timeSec: 1500, teamId: "blue-team" },
  ];
  const result = analyzeGame(game, championRoles);
  const gankCause = result.winCauses.find((cause) => cause.type === "gank_efficiency");
  assert.ok(gankCause);
  assert.equal(gankCause.displayedGankKillCount, 5);
  assert.equal(gankCause.evidence.rawGankKillCount, 7);
  assert.ok(result.winCauses.some((cause) => cause.type === "objective_dominance"));
});

test("gank win causes require both observed positions and a finite distance", () => {
  const game = baseGame();
  game.kills = Array.from({ length: 3 }, (_, index) => ({
    timeSec: 900 + index * 30,
    killerId: "blue-jungle",
    killerTeamId: "blue-team",
    killerRole: "JUNGLE",
    killerPos: null,
    victimId: "red-top",
    victimTeamId: "red-team",
    victimRole: "TOP",
    victimPos: null,
    distanceUnits: null,
  }));

  const result = analyzeGame(game, championRoles);
  assert.equal(result.winCauses.some((cause) => cause.type === "gank_efficiency"), false);

  game.kills = game.kills.map((kill) => ({
    ...kill,
    killerPos: { x: null, y: null },
    victimPos: { x: 100, y: 100 },
    distanceUnits: 0,
  }));
  assert.equal(analyzeGame(game, championRoles).winCauses.some((cause) => cause.type === "gank_efficiency"), false);

  game.kills = game.kills.map((kill) => ({
    ...kill,
    killerPos: { x: 100, y: 100 },
    victimPos: { x: 1000, y: 100 },
    distanceUnits: 900,
  }));
  assert.ok(analyzeGame(game, championRoles).winCauses.some((cause) => cause.type === "gank_efficiency"));
});

test("missing timestamps stay unavailable instead of becoming minute-zero deaths", () => {
  const game = baseGame();
  game.kills = [{
    timeSec: null,
    killerId: "blue-jungle",
    killerTeamId: "blue-team",
    victimId: "red-mid",
    victimTeamId: "red-team",
    killerPos: { x: 100, y: 100 },
    victimPos: { x: 200, y: 200 },
    distanceUnits: 141,
  }];

  const result = analyzeGame(game, championRoles);
  assert.equal(result.dataAvailability.kills, true);
  assert.equal(result.evidence.deduplicatedKillCount, 0);
  assert.equal(result.mistakes.some((mistake) => mistake.type === "early_death"), false);
});

test("invalid outcomes never receive verified win causes; missing role data is logged", () => {
  const invalid = analyzeGame({ ...baseGame(), eligible: false, outcomeVerified: false }, championRoles);
  assert.equal(invalid.outcomeVerified, false);
  assert.deepEqual(invalid.winCauses, []);

  const unknown = analyzeGame({
    ...baseGame(),
    picks: [{ teamId: "blue-team", playerId: "unknown-player", character: "Unmapped Champion" }],
    dataAvailability: { kills: false },
  }, championRoles);
  assert.deepEqual(unknown.fallbackLog, ["Unmapped Champion"]);
  assert.deepEqual(unknown.mistakes, []);
  assert.deepEqual(unknown.winCauses, []);

  const summary = analyzeSeries({ games: [{ ...baseGame(), sessionValid: false }, { ...baseGame(), finished: false }] }, championRoles);
  assert.equal(summary.excludedInvalid, 1);
  assert.equal(summary.skippedUnfinished, 1);
});

test("analyzeGame returns what-if alternatives for applicable same-role nearby slots", () => {
  const game = baseGame();
  game.picks = game.picks.map((pick) => ({
    ...pick,
    slot: pick.role === "SUPPORT" ? 9 : pick.role === "MID" ? 7 : 1,
  }));
  const profilesByTeam = new Map([[
    "blue-team",
    Array.from({ length: 3 }, (_, index) => ({
      gameId: `profile-${index}`,
      winnerTeamId: index === 1 ? "red-team" : "blue-team",
      picks: [{ teamId: "blue-team", character: "Nautilus", role: "SUPPORT", slot: 9 }],
    })),
  ]]);
  const result = analyzeGame(game, championRoles, profilesByTeam);
  assert.ok(Array.isArray(result.whatIf));
  assert.equal(result.whatIf.length, 1);
  assert.equal(result.whatIf[0].alternatives[0].champion, "Nautilus");
});

test("history UI exports renderEscort and invokes it from renderMistakeAnalysis", async () => {
  const source = await readFile(new URL("../public/history.js", import.meta.url), "utf8");
  assert.match(source, /function renderEscort\(data\)/);
  assert.match(source, /renderEscort\(data\.gameplayEscort \?\? null\)/);
  assert.match(source, /window\.C9HistoryAnalysis = Object\.freeze\(\{[^}]*renderEscort/s);
});