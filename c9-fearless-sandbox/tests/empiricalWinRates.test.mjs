import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  draftCompositionWinRate,
  fullItemWinRate,
  gankSuccessRate,
  loadEmpiricalIndex,
} from "../src/empiricalWinRates.mjs";

const championRoles = { champions: {
  Ahri: { roles: ["MID"], archetypes: ["MAGE"], damageType: "AP", threatTags: [] },
  Vi: { roles: ["JUNGLE"], archetypes: ["ENGAGE"], damageType: "AD", threatTags: [] },
  Leona: { roles: ["SUPPORT"], archetypes: ["ENGAGE"], damageType: "AD", threatTags: [] },
  Gnar: { roles: ["TOP"], archetypes: ["BRUISER"], damageType: "AD", threatTags: [] },
  Jinx: { roles: ["BOT"], archetypes: ["MARKSMAN"], damageType: "AD", threatTags: [] },
  Rell: { roles: ["SUPPORT"], archetypes: ["ENGAGE"], damageType: "AD", threatTags: [] },
  Ashe: { roles: ["BOT"], archetypes: ["MARKSMAN"], damageType: "AD", threatTags: [] },
} };

const targetPicks = ["Ahri", "Vi", "Gnar", "Jinx", "Rell"];

function makeGame(number, blueWins, includeTarget = true) {
  const teams = ["blue-team", "red-team"];
  const blueCharacters = includeTarget ? targetPicks : ["Ashe", "Ashe", "Ashe", "Ashe", "Ashe"];
  const redCharacters = ["Zed", "Rammus", "Morgana", "Caitlyn", "Thresh"];
  const picks = [
    ...blueCharacters.map((character, index) => ({
      teamId: teams[0], character, playerId: `blue-${number}-${index}`,
      role: championRoles.champions[character]?.roles?.[0] ?? null,
    })),
    ...redCharacters.map((character, index) => ({
      teamId: teams[1], character, playerId: `red-${number}-${index}`,
      role: championRoles.champions[character]?.roles?.[0] ?? null,
    })),
  ];
  const finalInventory = [0, 1, 2, 3].map((index) => ({
    teamId: teams[0], playerId: `blue-${number}-${index}`, itemIds: ["1", "2", "3", "4", "5"],
  }));
  return {
    gameId: `game-${number}`,
    seriesId: `series-${number}`,
    gameNumber: 1,
    finished: true,
    sessionValid: true,
    teams,
    winnerTeamId: blueWins ? teams[0] : teams[1],
    picks,
    finalInventory,
  };
}

test("composition and full-item rates use empirical denominators and withhold small samples", () => {
  const games = Array.from({ length: 10 }, (_, index) => makeGame(index, index < 4, index < 6));
  const index = { ready: true, games, fallbackLog: [] };
  const composition = draftCompositionWinRate(index, targetPicks, championRoles);
  assert.equal(composition.source, "empirical");
  assert.equal(composition.sampleSize, 6);
  assert.equal(composition.winRate, 4 / 6);

  const items = fullItemWinRate(index, null, championRoles);
  assert.equal(items.source, "empirical");
  assert.equal(items.sampleSize, 10);
  assert.equal(items.winRate, 4 / 10);

  const replayInventory = games[0].finalInventory.map((entry) => ({
    ...entry,
    gameId: games[0].gameId,
    itemIds: [],
  }));
  const withReplayInventory = fullItemWinRate(index, replayInventory, championRoles);
  assert.equal(withReplayInventory.sampleSize, 9);
  assert.equal(withReplayInventory.winRate, 3 / 9);

  const smallItemSample = fullItemWinRate({ ready: true, games: games.slice(0, 4) }, null, championRoles);
  assert.equal(smallItemSample.winRate, null);
  assert.equal(smallItemSample.sampleSize, 4);
  assert.equal(smallItemSample.reason, "insufficient_sample");

  const smallSample = draftCompositionWinRate({ ready: true, games: games.slice(0, 4) }, targetPicks, championRoles);
  assert.equal(smallSample.winRate, null);
  assert.equal(smallSample.sampleSize, 4);
  assert.equal(smallSample.reason, "insufficient_sample");
});

test("champion normalization matches punctuation in names without losing the source name", () => {
  const fixtureGame = makeGame(1, true, true);
  fixtureGame.picks.find((pick) => pick.teamId === "blue-team" && pick.character === "Jinx").character = "Kai'Sa";
  const roles = { champions: { ...championRoles.champions, "Kai'Sa": { roles: ["BOT"] } } };
  const requested = ["Ahri", "Vi", "Gnar", "Kai'Sa", "Rell"];
  const result = draftCompositionWinRate({ ready: true, games: [fixtureGame] }, requested, roles);
  assert.equal(result.sampleSize, 1);
  assert.ok(!result.fallbackLog.includes("Kai'Sa"));
});

test("gank rate requires mapped roles and positions, includes the 900-unit boundary, and logs unknown champions", () => {
  const picks = [
    { playerId: "jg", character: "Vi", teamId: "blue-team" },
    { playerId: "sup", character: "Leona", teamId: "blue-team" },
    { playerId: "top", character: "Gnar", teamId: "red-team" },
    { playerId: "mid", character: "Ahri", teamId: "red-team" },
    { playerId: "unknown", character: "Unmapped Champion", teamId: "red-team" },
  ];
  const kill = (killerId, victimId, distanceUnits = 900) => ({
    killerId,
    victimId,
    killerTeamId: "blue-team",
    victimTeamId: "red-team",
    killerPos: { x: 0, y: 0 },
    victimPos: { x: distanceUnits, y: 0 },
    distanceUnits,
  });
  const kills = [
    kill("jg", "top"),
    kill("sup", "mid", 899),
    kill("jg", "mid", 900),
    kill("jg", "top", 901),
    { ...kill("jg", "top"), victimPos: null },
    kill("unknown", "top"),
  ];
  const result = gankSuccessRate({ ready: true }, kills, picks, championRoles);
  assert.equal(result.source, "empirical");
  assert.equal(result.eligibleKillCount, 3);
  assert.equal(result.gankKillCount, 3);
  assert.equal(result.metric, "gank_kill_share");
  assert.match(result.interpretation, /failed gank attempts are not present/);
  assert.equal(result.winRate, null);
  assert.equal(result.reason, "insufficient_sample");
  assert.ok(result.fallbackLog.includes("Unmapped Champion"));
});

test("empirical index excludes invalid, unfinished, and winnerless metadata rows", async () => {
  const directory = await mkdtemp(join(tmpdir(), "empirical-index-"));
  try {
    await mkdir(join(directory, "meta"));
    const header = "game_id,series_id,game_number,finished,session_valid,winner_team_id,team1_id,team2_id,patch";
    const rows = [
      "valid,series,1,true,true,blue,blue,red,16.1",
      "invalid,series,2,true,false,blue,blue,red,16.1",
      "unfinished,series,3,false,false,,blue,red,16.1",
      "no-winner,series,4,true,true,,blue,red,16.1",
    ];
    await writeFile(join(directory, "meta", "games.csv"), `${header}\n${rows.join("\n")}\n`);
    const index = await loadEmpiricalIndex(directory, { profile: { games: [] } });
    assert.equal(index.ready, true);
    assert.equal(index.games.length, 1);
    assert.equal(index.excludedInvalid, 2);
    assert.equal(index.skippedUnfinished, 1);
    assert.equal(index.excludedNoWinner, 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("empirical composition index uses active roster picks across eligible GRID games", async () => {
  const directory = await mkdtemp(join(tmpdir(), "empirical-roster-index-"));
  try {
    await mkdir(join(directory, "meta"));
    const gameRows = [];
    const rosterRows = [];
    const redPicks = ["Zed", "Rammus", "Morgana", "Caitlyn", "Thresh"];
    for (let index = 0; index < 6; index += 1) {
      const gameId = `game-${index}`;
      const blueWins = index < 4;
      gameRows.push(`lol,series-${index},${gameId},1,true,true,${blueWins ? "blue" : "red"},blue,red,16.1`);
      for (const [teamId, characters] of [["blue", targetPicks], ["red", redPicks]]) {
        characters.forEach((character, playerIndex) => {
          rosterRows.push(`lol,${gameId},${teamId},${teamId}-${playerIndex},${character},active`);
        });
      }
    }
    rosterRows.push("lol,game-0,blue,substitute-player,Ashe,substitute");
    await writeFile(join(directory, "meta", "games.csv"), [
      "title,series_id,game_id,game_number,finished,session_valid,winner_team_id,team1_id,team2_id,patch",
      ...gameRows,
    ].join("\n"));
    await writeFile(join(directory, "meta", "rosters.csv"), [
      "title,game_id,team_id,player_id,character_name,participation_status",
      ...rosterRows,
    ].join("\n"));

    const index = await loadEmpiricalIndex(directory, { profile: { games: [] } });
    assert.equal(index.ready, true);
    assert.equal(index.rostersAvailable, true);
    assert.equal(index.games.length, 6);
    assert.ok(index.games.every((game) => game.picks.length === 10));
    assert.equal(index.skippedDraftIncomplete, 0);
    assert.equal(index.games[0].picks.some((pick) => pick.character === "Ashe"), false);
    const result = draftCompositionWinRate(index, targetPicks, championRoles);
    assert.equal(result.sampleSize, 6);
    assert.equal(result.winRate, 4 / 6);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("missing GRID and champion-role data fail closed with explicit source markers", async () => {
  const missing = await mkdtemp(join(tmpdir(), "missing-grid-index-"));
  try {
    const index = await loadEmpiricalIndex(join(missing, "absent"), { profile: { games: [] } });
    assert.equal(index.ready, false);
    for (const result of [
      draftCompositionWinRate(index, targetPicks, championRoles),
      fullItemWinRate(index, null, championRoles),
      gankSuccessRate(index, [], [], championRoles),
    ]) {
      assert.equal(result.source, "empirical");
      assert.equal(result.winRate, null);
    }
    assert.equal(draftCompositionWinRate({ ready: true, games: [] }, targetPicks, null).reason, "no_champion_roles");
    assert.equal(fullItemWinRate({ ready: true, games: [] }, [], null).reason, "no_champion_roles");
    assert.equal(gankSuccessRate({ ready: true }, [], [], null).reason, "no_champion_roles");
  } finally {
    await rm(missing, { recursive: true, force: true });
  }
});