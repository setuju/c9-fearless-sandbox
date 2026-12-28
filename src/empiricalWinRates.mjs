import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const cache = new Map();
const defaultFixture = require("./fixture-multi.json");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"' && field.length === 0) quoted = true;
    else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.length)) rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return [];
  const [headers, ...data] = rows;
  return data.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function booleanValue(value) {
  return ["true", "1", "yes"].includes(String(value ?? "").toLocaleLowerCase("en-US"));
}

function unavailableIndex(dataDir, reason) {
  return {
    ready: false,
    dataDir,
    reason,
    games: [],
    rostersAvailable: false,
    excludedInvalid: 0,
    skippedUnfinished: 0,
    excludedNoWinner: 0,
    skippedDraftIncomplete: 0,
    fallbackLog: [],
  };
}

function gameKey(game) {
  return `${game.seriesId}:${game.gameNumber}`;
}

export async function loadEmpiricalIndex(dataDir, enrichedFixture = defaultFixture) {
  const resolvedDir = resolve(dataDir || process.env.STL_DATA_DIR || join(homedir(), "saturumah/grid-starter"));
  const cacheKey = `${resolvedDir}:${enrichedFixture === defaultFixture ? "runtime-fixture" : "custom-fixture"}`;
  if (enrichedFixture === defaultFixture && cache.has(cacheKey)) return cache.get(cacheKey);

  const gamesPath = join(resolvedDir, "meta", "games.csv");
  const rostersPath = join(resolvedDir, "meta", "rosters.csv");
  let rows;
  try {
    rows = parseCsv(await readFile(gamesPath, "utf8"));
  } catch (error) {
    return unavailableIndex(resolvedDir, `GRID metadata is unavailable: ${error.message}`);
  }

  let rosterRows = [];
  let rosterReason = null;
  try {
    rosterRows = parseCsv(await readFile(rostersPath, "utf8"));
  } catch (error) {
    rosterReason = `GRID roster metadata is unavailable: ${error.message}`;
  }

  const rosterPicks = new Map();
  for (const row of rosterRows) {
    if (row.title && String(row.title).toLocaleLowerCase("en-US") !== "lol") continue;
    const participation = String(row.participation_status ?? "").toLocaleLowerCase("en-US");
    if (participation && participation !== "active") continue;
    const gameId = String(row.game_id ?? "");
    const teamId = String(row.team_id ?? "");
    const character = String(row.character_name ?? "").trim();
    if (!gameId || !teamId || !character) continue;
    const gamePicks = rosterPicks.get(gameId) ?? new Map();
    const playerId = String(row.player_id ?? "");
    const key = playerId || `${teamId}:${normalizeChampion(character)}`;
    gamePicks.set(key, {
      teamId,
      playerId: playerId || null,
      character,
      role: null,
    });
    rosterPicks.set(gameId, gamePicks);
  }

  const fixtureGames = new Map((enrichedFixture?.profile?.games ?? []).map((game) => [gameKey(game), game]));
  const counts = { excludedInvalid: 0, skippedUnfinished: 0, excludedNoWinner: 0, skippedDraftIncomplete: 0 };
  const games = [];
  for (const row of rows) {
    if (row.title && String(row.title).toLocaleLowerCase("en-US") !== "lol") continue;
    const game = {
      gameId: String(row.game_id ?? ""),
      seriesId: String(row.series_id ?? ""),
      gameNumber: Number(row.game_number),
      finished: booleanValue(row.finished),
      sessionValid: booleanValue(row.session_valid),
      winnerTeamId: String(row.winner_team_id ?? "") || null,
      teams: [String(row.team1_id ?? ""), String(row.team2_id ?? "")].filter(Boolean),
      patch: String(row.patch ?? "") || null,
    };
    game.picks = [...(rosterPicks.get(game.gameId)?.values() ?? [])];
    if (!game.finished) counts.skippedUnfinished += 1;
    else if (!game.sessionValid) counts.excludedInvalid += 1;
    else if (!game.winnerTeamId || !game.teams.includes(game.winnerTeamId)) counts.excludedNoWinner += 1;
    if (!game.finished || !game.sessionValid || !game.winnerTeamId
      || !game.teams.includes(game.winnerTeamId) || game.teams.length !== 2) continue;

    const enriched = fixtureGames.get(gameKey(game));
    if (enriched) Object.assign(game, enriched);
    if (!Array.isArray(game.picks) || game.picks.length !== 10) counts.skippedDraftIncomplete += 1;
    games.push(game);
  }
  const index = {
    ready: true,
    dataDir: resolvedDir,
    games,
    rostersAvailable: rosterReason === null,
    ...(rosterReason ? { rosterReason } : {}),
    ...counts,
    fallbackLog: [],
  };
  if (enrichedFixture === defaultFixture) cache.set(cacheKey, index);
  return index;
}

function normalizeChampion(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function championMap(championRoles) {
  return championRoles?.champions ?? championRoles;
}

function getChampionProfile(championRoles, name, fallbackLog) {
  const map = championMap(championRoles);
  const entry = map?.[name] ?? Object.entries(map ?? {}).find(([key]) => normalizeChampion(key) === normalizeChampion(name))?.[1];
  if (!entry) {
    if (name && !fallbackLog.includes(name)) fallbackLog.push(name);
    return { roles: [], archetypes: [], damageType: null, threatTags: [] };
  }
  return {
    roles: Array.isArray(entry.roles) ? entry.roles : [],
    archetypes: Array.isArray(entry.archetypes) ? entry.archetypes : [],
    damageType: entry.damageType ?? null,
    threatTags: Array.isArray(entry.threatTags) ? entry.threatTags : [],
  };
}

function noRolesResult() {
  return { winRate: null, sampleSize: 0, reason: "no_champion_roles", source: "empirical" };
}

function unavailableResult(index) {
  return { winRate: null, sampleSize: 0, reason: index?.reason ?? "index_unavailable", source: "empirical" };
}

function rateResult(wins, sampleSize, fallbackLog, extra = {}) {
  return {
    winRate: sampleSize < 5 ? null : wins / sampleSize,
    sampleSize,
    ...(sampleSize < 5 ? { reason: "insufficient_sample" } : {}),
    source: "empirical",
    fallbackLog: [...fallbackLog],
    ...extra,
  };
}

function pickName(pick) {
  return typeof pick === "string" ? pick : String(pick?.character ?? pick?.champion ?? "");
}

export function resolveInventoryItems(player = {}) {
  const ids = Array.isArray(player.itemIds)
    ? player.itemIds
    : Array.isArray(player.items) ? player.items.map((item) => item?.id).filter((id) => id !== undefined && id !== null) : [];
  const names = Array.isArray(player.itemNames) ? player.itemNames : [];
  const itemRecords = new Map((player.items ?? []).map((item) => [String(item?.id ?? ""), item?.name ?? null]));
  return ids.map((id, index) => {
    const key = String(id);
    const name = names[index] ?? itemRecords.get(key) ?? null;
    return { id: key, name: typeof name === "string" && name.trim() ? name : null };
  });
}

export function draftCompositionWinRate(index, picks, championRoles) {
  if (!championRoles) return noRolesResult();
  if (!index?.ready) return unavailableResult(index);
  const fallbackLog = [];
  const requested = (picks ?? []).map(pickName).filter(Boolean);
  for (const name of requested) getChampionProfile(championRoles, name, fallbackLog);
  if (requested.length < 4) return rateResult(0, 0, fallbackLog);

  let wins = 0;
  let sampleSize = 0;
  const targetNames = new Set(requested.map(normalizeChampion));
  for (const game of index.games ?? []) {
    if (!Array.isArray(game.picks) || game.picks.length < 10) continue;
    const picksByTeam = new Map();
    for (const pick of game.picks) {
      const team = String(pick.teamId ?? "");
      if (!team) continue;
      const names = picksByTeam.get(team) ?? new Set();
      names.add(normalizeChampion(pick.character));
      picksByTeam.set(team, names);
    }
    for (const [teamId, names] of picksByTeam) {
      const overlap = [...targetNames].filter((name) => names.has(name)).length;
      if (overlap < 4) continue;
      sampleSize += 1;
      if (String(game.winnerTeamId) === teamId) wins += 1;
    }
  }
  return rateResult(wins, sampleSize, fallbackLog);
}

export function fullItemWinRate(index, finalInventory, championRoles) {
  if (!championRoles) return noRolesResult();
  if (!index?.ready) return unavailableResult(index);
  const fallbackLog = [];
  const inventoryOverrides = Array.isArray(finalInventory) ? finalInventory : finalInventory?.players;
  let wins = 0;
  let sampleSize = 0;
  for (const game of index.games ?? []) {
    if (!Array.isArray(game.picks) || game.picks.length < 10) continue;
    for (const pick of game.picks) getChampionProfile(championRoles, pick.character, fallbackLog);
    const inventory = inventoryOverrides?.length && inventoryOverrides.some((entry) => entry.gameId === game.gameId)
      ? inventoryOverrides.filter((entry) => entry.gameId === game.gameId)
      : game.finalInventory ?? [];
    const builtByTeam = new Map();
    for (const player of inventory) {
      const teamId = String(player.teamId ?? "");
      if (!teamId) continue;
      const itemCount = new Set(resolveInventoryItems(player).map((item) => item.id)).size;
      if (itemCount >= 5) builtByTeam.set(teamId, (builtByTeam.get(teamId) ?? 0) + 1);
    }
    for (const [teamId, playersWithFullBuild] of builtByTeam) {
      const teamPicks = game.picks.filter((pick) => String(pick.teamId) === teamId);
      if (teamPicks.length < 4 || playersWithFullBuild < 4) continue;
      sampleSize += 1;
      if (String(game.winnerTeamId) === teamId) wins += 1;
    }
  }
  return rateResult(wins, sampleSize, fallbackLog);
}

export function gankSuccessRate(index, kills, picks, championRoles) {
  if (!championRoles) return noRolesResult();
  if (!index?.ready) return unavailableResult(index);
  const fallbackLog = [];
  const gameRows = Array.isArray(kills)
    ? [{ kills, picks: picks ?? [] }]
    : (index.games ?? []).map((game) => ({ kills: game.kills ?? [], picks: game.picks ?? [] }));
  let eligibleKills = 0;
  let gankKills = 0;
  for (const game of gameRows) {
    const roleByPlayer = new Map();
    for (const pick of game.picks) {
      const profile = getChampionProfile(championRoles, pick.character, fallbackLog);
      const role = pick.role ?? (profile.roles.length === 1 ? profile.roles[0] : null);
      if (pick.playerId && role) roleByPlayer.set(String(pick.playerId), String(role).toUpperCase());
    }
    for (const kill of game.kills) {
      if (!kill.killerPos || !kill.victimPos || kill.distanceUnits === null || kill.distanceUnits === undefined) continue;
      if (kill.distanceUnits > 900) continue;
      const killerRole = roleByPlayer.get(String(kill.killerId));
      const victimRole = roleByPlayer.get(String(kill.victimId));
      if (!killerRole || !victimRole || !kill.killerTeamId || !kill.victimTeamId || kill.killerTeamId === kill.victimTeamId) continue;
      if (["JUNGLE", "SUPPORT"].includes(killerRole) && !["JUNGLE", "SUPPORT"].includes(victimRole)) gankKills += 1;
      eligibleKills += 1;
    }
  }
  return rateResult(gankKills, eligibleKills, fallbackLog, {
    metric: "gank_kill_share",
    interpretation: "Share of observed kill events matching the role-and-distance gank proxy; failed gank attempts are not present in the event sample.",
    gankKillCount: gankKills,
    eligibleKillCount: eligibleKills,
  });
}

export function clearEmpiricalIndexCacheForTests() {
  cache.clear();
}