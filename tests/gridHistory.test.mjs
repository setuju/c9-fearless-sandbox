import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { handleApiRequest } from "../src/api.mjs";
import {
  clearGridHistoryCacheForTests,
  elapsedGameMinutes,
  getGridHistoryStatus,
  listGridGames,
  mergeGridDelta,
  reconstructGridGame,
  resolveRespawnPlayer,
} from "../src/gridHistory.mjs";

const validGameId = "11111111-1111-4111-8111-111111111111";
const invalidGameId = "22222222-2222-4222-8222-222222222222";
const unfinishedGameId = "33333333-3333-4333-8333-333333333333";
const seriesId = "3001";

function csvRow(values) {
  return values.map((value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(",");
}

function envelope(sequenceNumber, event) {
  return JSON.stringify({
    seriesId,
    sequenceNumber,
    occurredAt: `2025-03-01T00:00:${String(sequenceNumber).padStart(2, "0")}.000Z`,
    events: [event],
  });
}

async function createGridFixture(extraEvents = []) {
  const root = await mkdtemp(join(tmpdir(), "grid-history-test-"));
  await mkdir(join(root, "meta"), { recursive: true });
  await mkdir(join(root, "lol"), { recursive: true });
  const gamesHeader = ["title", "series_id", "game_id", "game_number", "map", "patch", "started_at", "finished", "winner_team_id", "team1_id", "team1_name", "team1_side", "team1_score", "team2_id", "team2_name", "team2_side", "team2_score", "session", "session_valid"];
  const games = [
    ["lol", seriesId, validGameId, 1, "Summoner's Rift", "15.2", "2025-03-01T00:00:00.000Z", "True", "11", "11", "Blue, Team", "blue", 20, "22", "Red Team", "red", 10, 1, "True"],
    ["lol", seriesId, invalidGameId, 2, "Summoner's Rift", "15.2", "2025-03-01T01:00:00.000Z", "True", "22", "11", "Blue, Team", "blue", 0, "22", "Red Team", "red", 1, 1, "False"],
    ["lol", seriesId, unfinishedGameId, 3, "Summoner's Rift", "15.2", "2025-03-01T02:00:00.000Z", "False", "", "11", "Blue, Team", "blue", 0, "22", "Red Team", "red", 0, 1, "True"],
  ];
  await writeFile(join(root, "meta", "games.csv"), [csvRow(gamesHeader), ...games.map(csvRow)].join("\n"));
  await writeFile(join(root, "lol", "series.csv"), [
    csvRow(["series_id", "event", "stage", "scheduled_start", "teams", "file"]),
    csvRow([seriesId, "Test Series", "Final", "2025-03-01T00:00:00.000Z", "Blue Team vs Red Team", `lol/events_${seriesId}_grid.jsonl.zst`]),
  ].join("\n"));
  const rosterHeader = ["title", "series_id", "game_id", "game_number", "team_id", "team_name", "side", "player_id", "player_name", "character_id", "character_name", "participation_status", "session"];
  const roster = [
    ["lol", seriesId, validGameId, 1, "11", "Blue, Team", "blue", "player-1", "Blue Player", "champ-1", "Aatrox", "active", 1],
    ["lol", seriesId, validGameId, 1, "22", "Red Team", "red", "player-2", "Red Player", "champ-2", "Ahri", "active", 1],
  ];
  await writeFile(join(root, "meta", "rosters.csv"), [csvRow(rosterHeader), ...roster.map(csvRow)].join("\n"));
  const gameState = { id: validGameId, sequenceNumber: 1, clock: "00:05:00", players: [{ id: "player-1", alive: true }] };
  const events = [
    envelope(1, {
      type: "team-picked-character",
      actor: { type: "team", state: { id: "11", side: "blue" } },
      target: { type: "character", state: { id: "champion-aatrox", name: "Aatrox" } },
      includesFullState: true,
      seriesState: { id: seriesId, games: [{ ...gameState, draftActions: [{ sequenceNumber: 1, type: "pick", drafter: { id: "11" }, draftable: { name: "Aatrox" } }] }] },
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1, draftActions: [{ sequenceNumber: 1, type: "pick", drafter: { id: "11" }, draftable: { name: "Aatrox" } }] }] },
    }),
    envelope(2, {
      type: "player-purchased-item",
      actor: { type: "player", state: { id: "player-1", side: "blue", game: { id: validGameId, money: 850, loadoutValue: 1200, netWorth: 3500, totalMoneyEarned: 4600, currentHealth: 750, alive: true, position: { x: 100, y: 200 } } } },
      target: { type: "item", state: { id: "3071", name: "Black Cleaver", quantity: 1 } },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, players: [{ id: "player-1", inventory: { items: [{ id: "3071", name: "Black Cleaver" }] } }] }] },
    }),
    envelope(3, {
      type: "player-killed-player",
      actor: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { id: validGameId, netWorth: 3500, position: { x: 110, y: 210 } } } },
      target: { type: "player", state: { id: "player-2", name: "Red Player", side: "red" } },
      assistants: [{ state: { name: "Blue Support" } }],
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, players: [{ id: "player-1", money: 950 }] }] },
    }),
    envelope(4, {
      type: "player-completed-slayBaron",
      actor: { type: "player", state: { id: "player-2", name: "Red Player", side: "red", game: { id: validGameId, netWorth: 3000 } } },
      target: { type: "npc", state: { id: "baron", name: "Baron Nashor" } },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, clock: "00:25:00" }] },
    }),
    envelope(5, {
      type: "player-completed-destroyTower",
      actor: { type: "player", state: { id: "player-1", side: "blue", game: { id: validGameId, netWorth: 5200 } } },
      target: { type: "tower", state: { id: "tower-1", name: "Mid Outer Turret" } },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, clock: "00:30:00" }] },
    }),
    envelope(6, {
      type: "team-won-game",
      actor: { type: "team", state: { id: "11", side: "blue" } },
      target: { type: "game", state: { id: validGameId, sequenceNumber: 1 } },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, finished: true }] },
    }),
    envelope(7, {
      type: "player-killed-player",
      target: { type: "player", state: { name: "Unknown target" } },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
    }),
    envelope(8, {
      type: "team-picked-character",
      target: { type: "character", state: {} },
      includesFullState: false,
      seriesStateDelta: { games: [{ id: "unrelated-game-id", sequenceNumber: 99 }] },
    }),
  ];
  const compressed = execFileSync("zstd", ["-q", "-c"], { input: `${[...events, ...extraEvents].join("\n")}\n` });
  await writeFile(join(root, "lol", `events_${seriesId}_grid.jsonl.zst`), compressed);
  return root;
}

async function withGridFixture(extraEvents, callback) {
  const root = await createGridFixture(extraEvents);
  const previous = process.env.STL_DATA_DIR;
  process.env.STL_DATA_DIR = root;
  clearGridHistoryCacheForTests();
  try {
    const payload = await reconstructGridGame(validGameId, {
      Aatrox: { roles: ["TOP"] },
      Ahri: { roles: ["MID"] },
    });
    await callback(payload);
  } finally {
    clearGridHistoryCacheForTests();
    if (previous === undefined) delete process.env.STL_DATA_DIR;
    else process.env.STL_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
}

test("partial GRID deltas preserve omitted fields and previously known entities", () => {
  const initial = {
    id: "game-1",
    clock: 10,
    players: [{ id: "p1", money: 100, position: { x: 2, y: 3 } }, { id: "p2", money: 50 }],
  };
  const merged = mergeGridDelta(initial, { players: [{ id: "p1", money: 125 }], clock: 11 });
  assert.equal(merged.clock, 11);
  assert.deepEqual(merged.players, [
    { id: "p1", money: 125, position: { x: 2, y: 3 } },
    { id: "p2", money: 50 },
  ]);
});

test("local replay only emits synchronized team gold from full GRID snapshots", async () => {
  const snapshots = [
    envelope(9, {
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{
        id: validGameId,
        sequenceNumber: 1,
        clock: { currentSeconds: 360 },
        teams: [
          { side: "blue", totalMoneyEarned: 5100 },
          { side: "red", totalMoneyEarned: 4700 },
        ],
      }] },
    }),
    envelope(10, {
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{
        id: validGameId,
        sequenceNumber: 1,
        clock: { currentSeconds: 600 },
        teams: [
          { side: "blue", totalMoneyEarned: 9100 },
          { side: "red", totalMoneyEarned: 8500 },
        ],
      }] },
    }),
    envelope(11, {
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{
        id: validGameId,
        sequenceNumber: 1,
        clock: { currentSeconds: 720 },
        teams: [{ side: "blue", totalMoneyEarned: 12000 }, { side: "red", totalMoneyEarned: null }],
      }] },
    }),
  ];

  await withGridFixture(snapshots, (payload) => {
    assert.deepEqual(payload.goldSnapshots, [
      { timeSec: 360, blueGold: 5100, redGold: 4700 },
      { timeSec: 600, blueGold: 9100, redGold: 8500 },
    ]);
    assert.equal(payload.goldSnapshotSource, "GRID full-state cumulative team gold");
  });
});

test("GRID metadata filters validity and reconstructs ordered observed events with bounded streaming", async () => {
  const root = await createGridFixture();
  const previous = process.env.STL_DATA_DIR;
  process.env.STL_DATA_DIR = root;
  clearGridHistoryCacheForTests();
  try {
    const status = await getGridHistoryStatus();
    assert.equal(status.available, true);
    assert.equal(status.gameCount, 3);
    assert.equal(status.eligibleGameCount, 1);
    const filtered = await listGridGames();
    assert.equal(filtered.games.length, 1);
    assert.equal(filtered.games[0].gameId, validGameId);
    const all = await listGridGames({ includeInvalid: true });
    assert.equal(all.games.length, 3);
    const invalidRow = all.games.find((game) => game.gameId === invalidGameId);
    assert.equal(invalidRow.eligible, false);
    assert.ok(invalidRow.validityReasons.includes("GRID session_valid is false"));
    const unfinishedRow = all.games.find((game) => game.gameId === unfinishedGameId);
    assert.equal(unfinishedRow.eligible, false);
    assert.ok(unfinishedRow.validityReasons.includes("game not finished"));

    const payload = await reconstructGridGame(validGameId, {
      Aatrox: { roles: ["TOP"] },
      Ahri: { roles: ["MID"] },
    });
    assert.equal(payload.game.outcomeVerified, true);
    assert.equal(payload.game.winner.name, "Blue, Team");
    assert.deepEqual(payload.timeline.map((event) => event.sequenceNumber), [1, 2, 3, 4, 5, 6, 7]);
    assert.ok(payload.timeline.some((event) => event.kind === "draft" && event.draftSlot === 1));
    assert.equal(payload.timeline.find((event) => event.kind === "draft" && event.draftSlot === 1).teamId, "11");
    assert.ok(payload.timeline.some((event) => event.kind === "item" && event.item.id === "3071"));
    assert.ok(payload.timeline.some((event) => event.kind === "combat" && event.assistants[0] === "Blue Support"));
    assert.ok(payload.timeline.some((event) => event.kind === "objective"));
    assert.ok(payload.timeline.some((event) => event.kind === "structure"));
    assert.equal(payload.timeline[2].role, "TOP");
    assert.equal(payload.timeline.at(-1).side, null);
    assert.match(payload.timeline.at(-1).label, /Unknown target/);
    assert.equal(payload.stream.partialStateMerged, true);
    assert.equal(payload.stream.fullSnapshotAvailable, true);
    assert.ok(payload.stream.uncompressedBytesRead > 0);
    assert.ok(payload.stream.maxLineCharacters <= payload.stream.maxJsonlLineCharacters);
    assert.ok(payload.analysis.situationalGuidance.length > 0);
    assert.ok(payload.timeline.some((event) => event.coachingCues.length > 0));
    assert.ok(payload.analysis.situationalGuidance.length < payload.timeline.length);
    assert.equal(payload.analysis.byTeam.find((team) => team.outcome === "win").teamName, "Blue, Team");
    assert.equal(payload.analysis.byTeam.find((team) => team.outcome === "loss").mistakes.length > 0, true);
    assert.equal(payload.analysis.mistakeAnalysis.outcomeVerified, true);
    assert.equal(payload.analysis.mistakeAnalysis.recommendImprovements.length, payload.analysis.mistakeAnalysis.mistakes.length);
    assert.equal(payload.analysis.mistakeAnalysis.dataAvailability.positions, true);
    for (const result of [
      ...Object.values(payload.analysis.empiricalRates.draftComposition),
      payload.analysis.empiricalRates.fullItemCompletion,
      payload.analysis.empiricalRates.gankSuccess,
    ]) {
      assert.equal(result.source, "empirical");
    }
    assert.equal(payload.analysis.empiricalRates.gankSuccess.metric, "gank_kill_share");
    assert.match(payload.analysis.empiricalRates.gankSuccess.interpretation, /failed gank attempts are not present/);

    const invalid = await reconstructGridGame(invalidGameId, {});
    assert.equal(invalid.game.sessionValid, false);
    assert.equal(invalid.game.finished, true);
    assert.equal(invalid.game.outcomeVerified, false);
    assert.equal(invalid.game.winner, null);
    assert.equal(invalid.analysis.byTeam.length, 0);

    const unfinished = await reconstructGridGame(unfinishedGameId, {});
    assert.equal(unfinished.game.finished, false);
    assert.equal(unfinished.game.sessionValid, true);
    assert.equal(unfinished.game.outcomeVerified, false);
    assert.equal(unfinished.analysis.byTeam.length, 0);

    const listRoute = await handleApiRequest("GET", "/api/grid/games", {}, {}, {});
    assert.equal(listRoute.status, 200);
    assert.equal(listRoute.payload.games.length, 1);
    const detailRoute = await handleApiRequest("GET", `/api/grid/games/${validGameId}`, {}, { championRoles: {} }, {});
    assert.equal(detailRoute.status, 200);
    assert.equal(detailRoute.payload.game.gameId, validGameId);
    const methodRoute = await handleApiRequest("POST", "/api/grid/games", {}, {}, {});
    assert.equal(methodRoute.status, 405);

    const feedPath = join(root, "lol", `events_${seriesId}_grid.jsonl.zst`);
    await writeFile(feedPath, execFileSync("zstd", ["-q", "-c"], { input: "{broken JSON}\n" }));
    await assert.rejects(() => reconstructGridGame(validGameId), (error) => {
      assert.equal(error.status, 422);
      assert.match(error.message, new RegExp(`GRID series ${seriesId}`));
      assert.ok(error.message.includes(feedPath));
      assert.match(error.message, /line 1/);
      return true;
    });
  } finally {
    clearGridHistoryCacheForTests();
    if (previous === undefined) delete process.env.STL_DATA_DIR;
    else process.env.STL_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test("GRID status degrades explicitly when local files are not configured", async () => {
  const root = await mkdtemp(join(tmpdir(), "grid-history-missing-"));
  const previous = process.env.STL_DATA_DIR;
  process.env.STL_DATA_DIR = join(root, "absent");
  clearGridHistoryCacheForTests();
  try {
    const status = await getGridHistoryStatus();
    assert.equal(status.available, false);
    assert.match(status.note, /not bundled/);
    await assert.rejects(() => listGridGames(), { status: 503 });
  } finally {
    clearGridHistoryCacheForTests();
    if (previous === undefined) delete process.env.STL_DATA_DIR;
    else process.env.STL_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test("timeline events normalize Data Dragon champion keys while preserving display names", async () => {
  const events = [
    envelope(9, {
      type: "team-picked-character",
      actor: { type: "team", state: { id: "11", side: "blue" } },
      target: { type: "character", state: { id: "leesin", name: "Lee Sin" } },
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
    }),
    envelope(10, {
      type: "team-banned-character",
      actor: { type: "team", state: { id: "22", side: "red" } },
      target: { type: "character", state: { id: "kaisa", name: "Kai'Sa" } },
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
    }),
  ];
  await withGridFixture(events, ({ timeline }) => {
    const leeSin = timeline.find((event) => event.target === "Lee Sin");
    const kaisa = timeline.find((event) => event.target === "Kai'Sa");
    assert.equal(leeSin.championKey, "LeeSin");
    assert.equal(kaisa.target, "Kai'Sa");
    assert.equal(kaisa.championKey, "Kaisa");
  });
});

test("timeline coach cues are available for each supported event kind", async () => {
  const events = [
    envelope(9, {
      type: "player-completed-increaseLevel",
      actor: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { id: validGameId } } },
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
    }),
    envelope(10, {
      type: "player-used-ability",
      actor: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { id: validGameId } } },
      target: { type: "ability", state: { name: "Aatrox Q" } },
      seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
    }),
  ];
  await withGridFixture(events, ({ timeline }) => {
    for (const kind of ["draft", "combat", "objective", "structure", "item", "level", "ability", "result"]) {
      const event = timeline.find((entry) => entry.kind === kind);
      assert.ok(event, `fixture should include ${kind}`);
      assert.equal(typeof event.coachCue, "string");
      assert.ok(event.coachCue.length > 0);
    }
  });
});

test("respawn resolution prefers the event player, then the closest death within 60 seconds", () => {
  const recentDeaths = new Map([["early", 100], ["late", 130], ["future", 200]]);
  assert.deepEqual(resolveRespawnPlayer({ playerId: "late", timeSec: 150 }, recentDeaths), { playerId: "late", source: "event" });
  assert.deepEqual([...recentDeaths.keys()], ["early", "future"]);

  recentDeaths.set("late", 130);
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 150 }, recentDeaths), { playerId: "late", source: "inferred" });
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 160 }, recentDeaths), { playerId: "early", source: "inferred" });
  assert.deepEqual([...recentDeaths.keys()], ["future"]);
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 190 }, recentDeaths), { playerId: null, source: "unavailable" });

  const boundary = new Map([["edge", 100]]);
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 161 }, boundary), { playerId: null, source: "unavailable" });
  assert.equal(boundary.has("edge"), true);
  assert.deepEqual(resolveRespawnPlayer({ timeSec: null }, boundary), { playerId: null, source: "unavailable" });
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 160 }, boundary), { playerId: "edge", source: "inferred" });
  assert.deepEqual(resolveRespawnPlayer({ timeSec: 160 }, new Map()), { playerId: null, source: "unavailable" });
});

test("respawn timeline events name the event player, an inferred victim, or report missing context", async () => {
  const gameActor = { type: "game", state: { id: validGameId, sequenceNumber: 1 } };
  const delta = { games: [{ id: validGameId, sequenceNumber: 1 }] };
  const lateEnvelope = (sequenceNumber, occurredAt, event) => JSON.stringify({ seriesId, sequenceNumber, occurredAt, events: [event] });
  const events = [
    envelope(12, { type: "game-respawned-player", actor: gameActor, seriesStateDelta: delta }),
    envelope(13, { type: "game-respawned-player", actor: gameActor, seriesStateDelta: delta }),
    envelope(20, {
      type: "player-killed-player",
      actor: { type: "player", state: { id: "player-2", name: "Red Player", side: "red", game: { id: validGameId } } },
      target: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { alive: false, currentHealth: 0 } } },
      seriesStateDelta: delta,
    }),
    envelope(30, {
      type: "game-respawned-player",
      actor: gameActor,
      target: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { alive: true, currentHealth: 900, position: { x: 500, y: 600 } } } },
      seriesStateDelta: delta,
    }),
    envelope(31, { type: "game-respawned-player", actor: gameActor, seriesStateDelta: delta }),
    envelope(40, {
      type: "player-killed-player",
      actor: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { id: validGameId } } },
      target: { type: "player", state: { id: "player-2", name: "Red Player", side: "red" } },
      seriesStateDelta: delta,
    }),
    lateEnvelope(101, "2025-03-01T00:01:41.000Z", { type: "game-respawned-player", actor: gameActor, seriesStateDelta: delta }),
  ];
  await withGridFixture(events, ({ timeline }) => {
    const bySequence = (sequenceNumber) => timeline.find((event) => event.sequenceNumber === sequenceNumber);

    const inferred = bySequence(12);
    assert.equal(inferred.kind, "respawn");
    assert.equal(inferred.player, "Red Player");
    assert.equal(inferred.playerId, "player-2");
    assert.equal(inferred.playerContext, "inferred");
    assert.equal(inferred.label, "Red Player respawned · inferred");
    assert.equal(inferred.side, "red");
    assert.equal(inferred.character, "Ahri");
    assert.equal(inferred.role, "MID");
    assert.deepEqual(inferred.stats, {});
    assert.match(inferred.coachCue, /inferred from the closest recorded kill within the previous 60 seconds/);

    const consumed = bySequence(13);
    assert.equal(consumed.player, null);
    assert.equal(consumed.playerId, null);
    assert.equal(consumed.playerContext, "unavailable");
    assert.equal(consumed.label, "Respawn · Context unavailable");
    assert.match(consumed.coachCue, /^Context unavailable/);

    const explicit = bySequence(30);
    assert.equal(explicit.player, "Blue Player");
    assert.equal(explicit.playerId, "player-1");
    assert.equal(explicit.playerContext, "event");
    assert.equal(explicit.label, "Blue Player respawned");
    assert.equal(explicit.side, "blue");
    assert.equal(explicit.role, "TOP");
    assert.equal(explicit.stats.alive, true);
    assert.equal(explicit.stats.currentHealth, 900);
    assert.deepEqual(explicit.position, { x: 500, y: 600 });
    assert.doesNotMatch(explicit.coachCue, /inferred/);

    assert.equal(bySequence(31).playerContext, "unavailable", "an explicit respawn clears the recorded death");
    const outsideWindow = bySequence(101);
    assert.equal(outsideWindow.timeSec, 101);
    assert.equal(outsideWindow.playerContext, "unavailable", "a death 61 seconds earlier is outside the window");
    assert.equal(outsideWindow.player, null);
  });
});

test("close-range kill cue calls out close range", async () => {
  const event = envelope(9, {
    type: "player-killed-player",
    actor: { type: "player", state: { id: "player-1", name: "Blue Player", side: "blue", game: { id: validGameId, position: { x: 100, y: 100 } } } },
    target: { type: "player", state: { id: "player-2", name: "Red Player", side: "red", game: { position: { x: 110, y: 120 } } } },
    seriesStateDelta: { games: [{ id: validGameId, sequenceNumber: 1 }] },
  });
  await withGridFixture([event], ({ timeline }) => {
    const kill = timeline.find((entry) => entry.sequenceNumber === 9);
    assert.ok(kill.distanceUnits < 900);
    assert.match(kill.coachCue, /close range/);
  });
});

test("elapsedGameMinutes parses MM:SS and HH:MM:SS consistently with clock seconds", () => {
  assert.equal(elapsedGameMinutes("25:00"), 25);
  assert.equal(elapsedGameMinutes("01:30:00"), 90);
  assert.equal(elapsedGameMinutes("01:02:30"), 62.5);
  assert.equal(elapsedGameMinutes("not a clock"), null);
  assert.equal(elapsedGameMinutes(undefined), null);
});
