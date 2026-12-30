import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { analyzeGame } from "./historyAnalysis.mjs";
import { draftCompositionWinRate, fullItemWinRate, gankSuccessRate, loadEmpiricalIndex } from "./empiricalWinRates.mjs";

const MAX_JSONL_LINE_CHARACTERS = 32 * 1024 * 1024;
const GRID_EVENT_TYPES = /^(team-(picked|banned)-character|player-(completed-increaseLevel|purchased-item|sold-item|lost-item|acquired-item|!purchased-item|pickedUp-item|killed-player|multikilled-player|completed-slay.*|completed-destroy.*|used-ability)|game-respawned-player|team-won-game|series-ended-game)$/i;
const RESPAWN_CONTEXT_WINDOW_SECONDS = 60;
const metadataCache = new Map();
const require = createRequire(import.meta.url);
const profileFixture = require("./fixture-multi.json");

function buildProfilesByTeam(games) {
  const profiles = new Map();
  for (const game of games ?? []) {
    if (game.finished === false || game.sessionValid === false || !game.winnerTeamId) continue;
    for (const teamId of [...new Set((game.picks ?? []).map((pick) => String(pick.teamId ?? "")).filter(Boolean))]) {
      const teamGames = profiles.get(teamId) ?? [];
      teamGames.push(game);
      profiles.set(teamId, teamGames);
    }
  }
  return profiles;
}

const profilesByTeam = buildProfilesByTeam(profileFixture.profile?.games);

export class GridHistoryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function dataDirectory() {
  return resolve(process.env.STL_DATA_DIR || join(homedir(), "saturumah", "grid-starter"));
}

function parseCsv(contents) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index];
    if (quoted) {
      if (character === '"' && contents[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && contents[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("CSV metadata has an unterminated quoted field.");
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows.shift() ?? [];
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function booleanValue(value) {
  return String(value ?? "").toLocaleLowerCase("en-US") === "true";
}

function normalizeChampion(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

async function loadMetadata() {
  const root = dataDirectory();
  if (metadataCache.has(root)) return metadataCache.get(root);
  const pending = (async () => {
    const gamesPath = join(root, "meta", "games.csv");
    const seriesPath = join(root, "lol", "series.csv");
    if (!existsSync(gamesPath) || !existsSync(seriesPath)) {
      throw new GridHistoryError(503, `Local GRID metadata is unavailable under ${root}; set STL_DATA_DIR to the GRID starter directory.`);
    }
    let gameRows;
    let seriesRows;
    try {
      [gameRows, seriesRows] = await Promise.all([
        readFile(gamesPath, "utf8").then(parseCsv),
        readFile(seriesPath, "utf8").then(parseCsv),
      ]);
    } catch (error) {
      if (error instanceof GridHistoryError) throw error;
      throw new GridHistoryError(503, `Unable to read local GRID metadata: ${error.message}`);
    }
    const seriesById = new Map(seriesRows.map((row) => [String(row.series_id), row]));
    const games = gameRows
      .filter((row) => String(row.title).toLocaleLowerCase("en-US") === "lol")
      .map((row) => {
        const seriesId = String(row.series_id);
        const gameId = String(row.game_id);
        const finished = booleanValue(row.finished);
        const sessionValid = booleanValue(row.session_valid);
        const winnerTeamId = String(row.winner_team_id ?? "");
        const series = seriesById.get(seriesId);
        const feedPath = join(root, "lol", `events_${seriesId}_grid.jsonl.zst`);
        const teams = [1, 2].map((number) => ({
          id: String(row[`team${number}_id`] ?? ""),
          name: String(row[`team${number}_name`] ?? "Unknown team"),
          side: String(row[`team${number}_side`] ?? "").toLocaleLowerCase("en-US"),
          score: row[`team${number}_score`] === "" ? null : Number(row[`team${number}_score`]),
        }));
        const reasons = [];
        if (!finished) reasons.push("game not finished");
        if (!sessionValid) reasons.push("GRID session_valid is false");
        if (!teams.some((team) => team.id === winnerTeamId)) reasons.push("winner team ID is missing or not in this game");
        if (!series) reasons.push("series metadata row is missing");
        if (!existsSync(feedPath)) reasons.push("event feed is missing");
        return {
          gameId,
          seriesId,
          gameNumber: Number(row.game_number),
          patch: row.patch || null,
          startedAt: row.started_at || null,
          finished,
          sessionValid,
          winnerTeamId: winnerTeamId || null,
          teams,
          eventFeedAvailable: existsSync(feedPath),
          eligible: reasons.length === 0,
          validityReasons: reasons,
        };
      })
      .filter((game) => game.gameId);
    return { root, games, seriesById };
  })();
  metadataCache.set(root, pending);
  try {
    return await pending;
  } catch (error) {
    metadataCache.delete(root);
    throw error;
  }
}

async function loadRoster(root, gameId, championRoles) {
  const path = join(root, "meta", "rosters.csv");
  if (!existsSync(path)) return { byPlayerId: new Map(), byChampion: new Map(), available: false };
  const rows = parseCsv(await readFile(path, "utf8"));
  const byPlayerId = new Map();
  const byChampion = new Map();
  for (const row of rows) {
    if (String(row.game_id) !== gameId) continue;
    const name = String(row.character_name ?? "").trim();
    const normalized = normalizeChampion(name);
    const profileName = Object.keys(championRoles ?? {}).find((candidate) => normalizeChampion(candidate) === normalized);
    const profile = profileName ? championRoles[profileName] : null;
    const roles = profile?.roles ?? [];
    const rosterEntry = {
      playerId: String(row.player_id ?? ""),
      playerName: String(row.player_name ?? "Unknown player"),
      teamId: String(row.team_id ?? ""),
      teamName: String(row.team_name ?? "Unknown team"),
      side: String(row.side ?? "").toLocaleLowerCase("en-US"),
      champion: name,
      inferredRole: roles.length === 1 ? roles[0] : null,
      possibleRoles: roles,
      roleSource: roles.length === 1 ? "curated champion-role map; inferred" : "not provided by roster; ambiguous or unmapped",
    };
    if (rosterEntry.playerId) byPlayerId.set(rosterEntry.playerId, rosterEntry);
    if (normalized) byChampion.set(normalized, rosterEntry);
  }
  return { byPlayerId, byChampion, available: true };
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
  }
  return value;
}

function identity(value) {
  if (!value || typeof value !== "object") return null;
  for (const key of ["id", "statePath", "sequenceNumber", "playerId", "gameId"]) {
    if (value[key] !== undefined && value[key] !== null) return `${key}:${value[key]}`;
  }
  return null;
}

export function mergeGridDelta(previous, delta) {
  if (delta === undefined) return clone(previous);
  if (delta === null || typeof delta !== "object") return delta;
  if (Array.isArray(delta)) {
    const merged = Array.isArray(previous) ? previous.map(clone) : [];
    for (let index = 0; index < delta.length; index += 1) {
      const incoming = delta[index];
      const key = identity(incoming);
      const existingIndex = key ? merged.findIndex((entry) => identity(entry) === key) : index;
      if (existingIndex >= 0 && existingIndex < merged.length) {
        merged[existingIndex] = mergeGridDelta(merged[existingIndex], incoming);
      } else {
        merged.push(clone(incoming));
      }
    }
    return merged;
  }
  const merged = previous && !Array.isArray(previous) && typeof previous === "object" ? clone(previous) : {};
  for (const [key, value] of Object.entries(delta)) {
    merged[key] = key in merged ? mergeGridDelta(merged[key], value) : clone(value);
  }
  return merged;
}

function entityState(entity) {
  return entity?.state && typeof entity.state === "object" ? entity.state : {};
}

function eventGameReferences(event) {
  const references = new Set();
  const add = (value) => {
    if (value !== undefined && value !== null && String(value)) references.add(String(value));
  };
  const actor = entityState(event.actor);
  const target = entityState(event.target);
  add(actor.game?.id);
  add(actor.gameId);
  add(actor.game?.sequenceNumber);
  add(target.game?.id);
  add(target.gameId);
  add(target.game?.sequenceNumber);
  if (event.target?.type === "game") add(target.id);
  for (const game of event.seriesStateDelta?.games ?? []) {
    add(game?.id);
    add(game?.sequenceNumber);
  }
  return references;
}

function eventMatchesGame(event, selected) {
  const references = eventGameReferences(event);
  return references.has(selected.gameId) || references.has(String(selected.gameNumber));
}

function safeStats(game = {}) {
  const result = {};
  for (const key of ["money", "loadoutValue", "netWorth", "totalMoneyEarned", "currentHealth", "alive", "respawnClock", "level", "clock"]) {
    if (game[key] !== undefined && game[key] !== null) result[key] = game[key];
  }
  if (game.position && Number.isFinite(Number(game.position.x)) && Number.isFinite(Number(game.position.y))) {
    result.position = { x: Number(game.position.x), y: Number(game.position.y) };
  }
  if (Array.isArray(game.inventory?.items)) {
    result.inventory = game.inventory.items.map((item) => ({
      id: item?.id ?? null,
      name: item?.name ?? null,
      quantity: item?.quantity ?? null,
      equipped: item?.equipped ?? null,
      stashed: item?.stashed ?? null,
    }));
  }
  return result;
}

function clockToSeconds(clock) {
  if (clock && typeof clock === "object") {
    const seconds = Number(clock.currentSeconds);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null;
  }
  if (typeof clock !== "string") return null;
  const parts = clock.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!parts) return null;
  return parts[3] === undefined
    ? Number(parts[1]) * 60 + Number(parts[2])
    : Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

function fullStateTeamGoldSnapshot(game) {
  const timeSec = clockToSeconds(game?.clock ?? game?.game?.clock);
  if (timeSec === null) return null;
  const teams = Array.isArray(game?.teams) ? game.teams : [];
  const totals = { blue: null, red: null };
  for (const side of ["blue", "red"]) {
    const matches = teams.filter((team) => String(team?.side ?? "").toLocaleLowerCase("en-US") === side);
    if (matches.length !== 1) return null;
    const rawGold = matches[0].totalMoneyEarned;
    if (rawGold === null || rawGold === undefined || rawGold === "") return null;
    const gold = Number(rawGold);
    if (!Number.isFinite(gold) || gold < 0) return null;
    totals[side] = gold;
  }
  return { timeSec, blueGold: totals.blue, redGold: totals.red };
}

function eventPosition(state) {
  const position = state?.game?.position ?? state?.position;
  const x = Number(position?.x);
  const y = Number(position?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function toDDragonChampionKey(name) {
  if (!name) return null;
  const specialMap = {
    wukong: "MonkeyKing",
    "nunu & willump": "Nunu",
    "renata glasc": "Renata",
    "bel'veth": "Belveth",
    "cho'gath": "Chogath",
    "kai'sa": "Kaisa",
    "kha'zix": "Khazix",
    "kog'maw": "KogMaw",
    "rek'sai": "RekSai",
    "vel'koz": "Velkoz",
    leblanc: "Leblanc",
  };
  const lower = String(name).toLocaleLowerCase("en-US");
  if (specialMap[lower]) return specialMap[lower];
  return String(name).replace(/[^a-zA-Z0-9]/g, "") || null;
}

function eventCoachCue({ kind, type, label, player, character, target, item, side, distanceUnits }) {
  const actor = player ?? "Team";
  if (kind === "draft") {
    if (type.includes("banned")) {
      return `${target ?? "Champion"} banned — check if this denies the opponent's comfort pool or opens a counter window.`;
    }
    return `${character ?? target ?? "Champion"} locked for ${side ?? "team"} — verify role fit and whether this removes an opponent comfort pick.`;
  }
  if (kind === "combat") {
    const range = distanceUnits !== null && distanceUnits < 900
      ? "close range — likely a gank"
      : "mid-range — check if this was a rot/gank";
    return `${player ?? character ?? "Player"} killed ${target ?? "opponent"} (${range}) — assess follow-up objective access.`;
  }
  if (kind === "objective") return `${actor} secured ${label} — convert into a cross-map trade, vision setup, or reset.`;
  if (kind === "structure") return `${actor} destroyed ${label} — convert the resulting map pressure into a safe reset, vision, or cross-map trade.`;
  if (kind === "item") return `${player ?? character ?? "Player"} purchased ${item?.name ?? target ?? "an item"} — track whether this accelerates a power spike.`;
  if (kind === "level") return `${player ?? character ?? "Player"} gained a level — respect the next ability breakpoint.`;
  if (kind === "ability") return `${player ?? character ?? "Player"} used ${target ?? "an ability"} — note cooldown spent for follow-up trades.`;
  if (kind === "respawn") return `${player ?? character ?? "Player"} respawned — recheck team numbers before the next contested objective.`;
  if (kind === "result") return `${label} — the game state has changed; reassess priorities.`;
  return "Event observed — assess map state before the next decision.";
}

function normalizeTimelineEvent(envelope, event, eventIndex, selected, roster) {
  const actor = entityState(event.actor);
  const target = entityState(event.target);
  const actorRoster = roster.byPlayerId.get(String(actor.id ?? ""));
  const targetRoster = roster.byPlayerId.get(String(target.id ?? ""));
  const actorGame = actor.game ?? {};
  const targetGame = target.game ?? {};
  const actorPosition = eventPosition(actor);
  const targetPosition = eventPosition(target);
  const gameClock = clockToSeconds(actorGame.clock ?? targetGame.clock);
  const occurredAt = Date.parse(String(envelope.occurredAt ?? ""));
  const gameStartedAt = Date.parse(String(selected.startedAt ?? ""));
  const timeSec = gameClock ?? (Number.isFinite(occurredAt) && Number.isFinite(gameStartedAt)
    ? Math.max(0, Math.round((occurredAt - gameStartedAt) / 1000))
    : null);
  const baseType = String(event.type ?? "unknown");
  const isDraft = baseType === "team-picked-character" || baseType === "team-banned-character";
  const draftAction = (event.seriesStateDelta?.games ?? [])
    .flatMap((game) => game?.draftActions ?? [])
    .find((action) => String(action?.draftable?.name ?? action?.character ?? "") === String(target.name ?? "")
      && String(action?.type ?? "").toLocaleLowerCase("en-US").includes(baseType.includes("banned") ? "ban" : "pick"));
  const draftTeamId = draftAction?.drafter?.id ?? draftAction?.drafterId ?? null;
  const side = String(actor.side ?? actorRoster?.side ?? target.side ?? "").toLocaleLowerCase("en-US") || null;
  const playerName = actor.name ?? actorRoster?.playerName ?? null;
  const characterName = actor.character?.name ?? actorRoster?.champion ?? actor.characterName ?? null;
  const targetName = target.name ?? target.item?.name ?? target.character?.name ?? null;
  const itemEvent = /item/i.test(baseType);
  const kind = isDraft ? "draft"
    : /killed-player|multikilled-player/i.test(baseType) ? "combat"
      : /slay/i.test(baseType) ? "objective"
        : /destroy/i.test(baseType) ? "structure"
          : itemEvent ? "item"
            : /increaseLevel/i.test(baseType) ? "level"
              : /used-ability/i.test(baseType) ? "ability"
              : /respawn/i.test(baseType) ? "respawn"
                : "result";
  const label = isDraft
    ? `${baseType.includes("banned") ? "Ban" : "Pick"}: ${targetName ?? "unknown champion"}`
    : kind === "combat" ? `${playerName ?? characterName ?? "Player"} ${baseType.includes("multi") ? "multikill" : "killed"} ${target.name ?? "opponent"}`
      : kind === "item" ? `${playerName ?? characterName ?? "Player"} ${baseType.replace(/^player-/, "").replace(/-/g, " ")}${targetName ? ` · ${targetName}` : ""}`
        : kind === "objective" || kind === "structure" ? `${playerName ?? characterName ?? "Team"} · ${baseType.replace(/^player-completed-/, "").replace(/-/g, " ")}`
          : kind === "level" ? `${playerName ?? characterName ?? "Player"} gained a level`
            : kind === "ability" ? `${playerName ?? characterName ?? "Player"} used ${targetName ?? event.action?.name ?? "an ability"}`
            : kind === "respawn" ? `${playerName ?? characterName ?? "Player"} respawned`
            : baseType.replace(/-/g, " ");
  const coachCue = eventCoachCue({
    kind,
    type: baseType,
    label,
    player: playerName,
    character: characterName,
    target: targetName,
    item: itemEvent ? { name: targetName } : null,
    side,
    distanceUnits: kind === "combat" && actorPosition && targetPosition
      ? Math.hypot(actorPosition.x - targetPosition.x, actorPosition.y - targetPosition.y)
      : null,
  });
  const game = actorGame.id ? actorGame : targetGame;
  return {
    sequenceNumber: Number(envelope.sequenceNumber) || 0,
    eventIndex,
    occurredAt: String(envelope.occurredAt ?? ""),
    timeSec,
    type: baseType,
    kind,
    label,
    side,
    player: playerName,
    playerId: String(actor.id ?? "") || null,
    teamId: actorRoster?.teamId ?? (isDraft && draftTeamId !== null ? String(draftTeamId) : null),
    character: characterName,
    championKey: toDDragonChampionKey(isDraft ? targetName : characterName),
    role: actorRoster?.inferredRole ?? null,
    roleSource: actorRoster?.roleSource ?? "lane/role not present in this event",
    target: targetName,
    targetId: target.id ?? null,
    targetPlayerId: targetRoster?.playerId ?? (target.id && targetRoster ? String(target.id) : null),
    targetTeamId: targetRoster?.teamId ?? null,
    targetRole: targetRoster?.inferredRole ?? null,
    killerPos: kind === "combat" ? actorPosition : null,
    victimPos: kind === "combat" ? targetPosition : null,
    distanceUnits: kind === "combat" && actorPosition && targetPosition
      ? Math.hypot(actorPosition.x - targetPosition.x, actorPosition.y - targetPosition.y)
      : null,
    position: actorPosition,
    action: event.action ?? null,
    draftSlot: draftAction?.sequenceNumber ?? null,
    stats: safeStats(game),
    item: itemEvent ? {
      id: target.id ?? target.item?.id ?? null,
      name: targetName,
      quantity: target.quantity ?? target.item?.quantity ?? null,
    } : null,
    coachCue,
    assistants: [...new Set([event.assistants, event.assists, event.action?.assists]
      .filter(Array.isArray)
      .flat()
      .map((assistant) => assistant?.state?.name ?? assistant?.name)
      .filter(Boolean))],
  };
}

function eventPlayerId(entity, roster) {
  const id = String(entityState(entity).id ?? entity?.id ?? "");
  if (!id) return null;
  return entity?.type === "player" || roster.byPlayerId.has(id) ? id : null;
}

export function resolveRespawnPlayer({ playerId = null, timeSec = null } = {}, recentDeaths = new Map()) {
  if (playerId !== null && playerId !== undefined && String(playerId)) {
    recentDeaths.delete(String(playerId));
    return { playerId: String(playerId), source: "event" };
  }
  let closest = null;
  if (Number.isFinite(timeSec)) {
    for (const [victimId, deathTime] of recentDeaths) {
      const elapsed = timeSec - deathTime;
      if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > RESPAWN_CONTEXT_WINDOW_SECONDS) continue;
      if (!closest || elapsed < closest.elapsed) closest = { victimId, elapsed };
    }
  }
  if (!closest) return { playerId: null, source: "unavailable" };
  recentDeaths.delete(closest.victimId);
  return { playerId: closest.victimId, source: "inferred" };
}

function normalizeRespawnEvent(envelope, event, eventIndex, selected, roster, recentDeaths, playerStates) {
  const observed = normalizeTimelineEvent(envelope, event, eventIndex, selected, roster);
  const eventEntity = [event.target, event.actor].find((entity) => eventPlayerId(entity, roster));
  const resolution = resolveRespawnPlayer({
    playerId: eventEntity ? eventPlayerId(eventEntity, roster) : null,
    timeSec: observed.timeSec,
  }, recentDeaths);
  let resolved = null;
  if (resolution.playerId) {
    const known = eventEntity ? entityState(eventEntity) : playerStates.get(resolution.playerId) ?? {};
    const state = eventEntity ? { ...known, id: resolution.playerId } : { id: resolution.playerId };
    if (!eventEntity) {
      for (const key of ["name", "side", "teamId", "character", "characterName"]) {
        if (known[key] !== undefined && known[key] !== null) state[key] = known[key];
      }
    }
    resolved = normalizeTimelineEvent(envelope, { ...event, actor: { type: "player", state }, target: null }, eventIndex, selected, roster);
  }
  if (!resolved || (!resolved.player && !resolved.character)) {
    return {
      ...observed,
      label: "Respawn · Context unavailable",
      player: null,
      playerId: null,
      character: null,
      championKey: null,
      playerContext: "unavailable",
      coachCue: `Context unavailable — this respawn event did not identify a player and no recorded kill within the previous ${RESPAWN_CONTEXT_WINDOW_SECONDS} seconds matched it.`,
    };
  }
  if (resolution.source === "inferred") {
    return {
      ...resolved,
      timeSec: observed.timeSec,
      label: `${resolved.label} · inferred`,
      playerContext: "inferred",
      coachCue: `${resolved.coachCue} Player inferred from the closest recorded kill within the previous ${RESPAWN_CONTEXT_WINDOW_SECONDS} seconds; the respawn event itself did not identify a player.`,
    };
  }
  return { ...resolved, timeSec: observed.timeSec, playerContext: "event" };
}

function picksFromRoster(roster) {
  return [...roster.byPlayerId.values()].map((player) => ({
    playerId: player.playerId,
    teamId: player.teamId,
    side: player.side,
    character: player.champion,
    role: player.inferredRole,
  }));
}

function sampledPositions(timeline) {
  const samples = new Map();
  for (const event of timeline) {
    if (event.timeSec === null) continue;
    const observations = [
      { playerId: event.playerId, teamId: event.teamId, position: event.position },
      { playerId: event.targetPlayerId, teamId: event.targetTeamId, position: event.victimPos },
    ];
    for (const observation of observations) {
      if (!observation.playerId || !observation.position) continue;
      const key = `${observation.playerId}:${Math.floor(event.timeSec)}`;
      if (!samples.has(key)) samples.set(key, {
        timeSec: event.timeSec,
        playerId: observation.playerId,
        teamId: observation.teamId,
        x: observation.position.x,
        y: observation.position.y,
        sourceType: event.type,
      });
    }
  }
  return [...samples.values()];
}

function inventoryFromTimeline(timeline, roster) {
  const itemsByPlayer = new Map([...roster.byPlayerId.keys()].map((playerId) => [playerId, new Map()]));
  let atTwentyFive = null;
  const snapshot = () => [...roster.byPlayerId.values()].map((player) => ({
    playerId: player.playerId,
    teamId: player.teamId,
    itemIds: [...(itemsByPlayer.get(player.playerId)?.keys() ?? [])],
    itemNames: [...(itemsByPlayer.get(player.playerId)?.values() ?? [])].map((item) => item.name),
  }));
  for (const event of timeline) {
    if (event.kind !== "item" || !event.playerId || !event.item?.id) continue;
    const inventory = itemsByPlayer.get(event.playerId);
    if (!inventory) continue;
    const id = String(event.item.id);
    const previous = inventory.get(id);
    const quantity = Number(event.item.quantity);
    if (/purchased|acquired|pickedup/i.test(event.type)) {
      inventory.set(id, {
        name: event.item.name ?? previous?.name ?? null,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : (previous?.quantity ?? 0) + 1,
      });
    } else if (/sold|lost/i.test(event.type) && previous) {
      if (Number.isFinite(quantity) && quantity > 0) previous.quantity = quantity;
      else if (previous.quantity > 1) previous.quantity -= 1;
      else inventory.delete(id);
    }
    if (event.timeSec !== null && event.timeSec <= 25 * 60) atTwentyFive = snapshot();
  }
  const finalInventory = snapshot().map((entry) => ({ ...entry, timeSec: null }));
  return {
    finalInventory,
    inventoryTracks: atTwentyFive ? [{ timeSec: 25 * 60, players: atTwentyFive }] : [],
  };
}

function mergeGamePlayers(playerStates, game) {
  for (const player of game?.players ?? []) {
    const raw = player?.state && typeof player.state === "object" ? player.state : player;
    const id = String(raw.id ?? player?.id ?? "");
    if (!id) continue;
    playerStates.set(id, mergeGridDelta(playerStates.get(id), { ...raw, id }));
  }
}

function mergeEventEntity(playerStates, entity) {
  if (!entity) return entity;
  const raw = entityState(entity);
  const id = String(raw.id ?? "");
  if (!id) return entity;
  const state = mergeGridDelta(playerStates.get(id), raw);
  playerStates.set(id, state);
  return { ...entity, state };
}

function eventIsRelevant(type) {
  return GRID_EVENT_TYPES.test(String(type ?? ""));
}

async function* streamJsonLines(readable, stats, context) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffered = "";
  for await (const chunk of readable) {
    stats.uncompressedBytes += chunk.byteLength;
    buffered += decoder.decode(chunk, { stream: true });
    stats.maxBufferedCharacters = Math.max(stats.maxBufferedCharacters, buffered.length);
    let newline = buffered.indexOf("\n");
    while (newline >= 0) {
      if (newline > MAX_JSONL_LINE_CHARACTERS) throw new GridHistoryError(422, `${context} contains a JSONL line over the ${MAX_JSONL_LINE_CHARACTERS} character safety limit.`);
      stats.maxLineCharacters = Math.max(stats.maxLineCharacters, newline);
      yield buffered.slice(0, newline).replace(/\r$/, "");
      buffered = buffered.slice(newline + 1);
      newline = buffered.indexOf("\n");
    }
    if (buffered.length > MAX_JSONL_LINE_CHARACTERS) throw new GridHistoryError(422, `${context} contains a JSONL line over the ${MAX_JSONL_LINE_CHARACTERS} character safety limit.`);
  }
  buffered += decoder.decode();
  if (buffered.trim()) {
    if (buffered.length > MAX_JSONL_LINE_CHARACTERS) throw new GridHistoryError(422, `${context} contains a JSONL line over the ${MAX_JSONL_LINE_CHARACTERS} character safety limit.`);
    yield buffered.replace(/\r$/, "");
  }
}

function statsForSide(timeline, side) {
  const events = timeline.filter((event) => event.side === side);
  return {
    kills: events.filter((event) => /killed-player|multikilled-player/i.test(event.type)).length,
    objectives: events.filter((event) => /slay/i.test(event.type)).length,
    structures: events.filter((event) => /destroy/i.test(event.type)).length,
    latestNetWorth: events.map((event) => Number(event.stats.netWorth)).filter(Number.isFinite).at(-1) ?? null,
    latestLoadout: events.map((event) => Number(event.stats.loadoutValue)).filter(Number.isFinite).at(-1) ?? null,
  };
}

function reviewAnalysis(selected, timeline) {
  const verified = selected.eligible;
  const base = {
    verified,
    status: verified ? "verified GRID outcome metadata" : "unverified; excluded from win/loss claims",
    limitations: ["Observed differences are review leads, not proof that one event caused the result.", "A missing event is not evidence that an action did not happen unless the feed and session are complete and valid."],
    byTeam: [],
  };
  if (!verified) return base;
  const economyAtEvent = [];
  const latestBySide = new Map();
  for (const [index, event] of timeline.entries()) {
    if (event.side && Number.isFinite(Number(event.stats.netWorth))) {
      latestBySide.set(event.side, {
        netWorth: Number(event.stats.netWorth),
        sequenceNumber: event.sequenceNumber,
      });
    }
    economyAtEvent[index] = new Map(latestBySide);
  }
  const teams = selected.teams.map((team) => ({
    ...team,
    won: team.id === selected.winnerTeamId,
    stats: statsForSide(timeline, team.side),
  }));
  const byTeam = teams.map((team) => {
    const opponent = teams.find((candidate) => candidate.id !== team.id);
    const advantages = [];
    if (team.stats.kills !== opponent.stats.kills) {
      advantages.push(`${team.won ? "Winner" : "Opponent"} recorded ${team.stats.kills} kill events versus ${opponent.stats.kills}; this is observed combat context, not causal attribution.`);
    }
    if (team.stats.objectives !== opponent.stats.objectives) {
      advantages.push(`${team.won ? "Winner" : "Opponent"} recorded ${team.stats.objectives} objective-slay events versus ${opponent.stats.objectives}.`);
    }
    if (team.stats.structures !== opponent.stats.structures) {
      advantages.push(`${team.won ? "Winner" : "Opponent"} recorded ${team.stats.structures} structure-destruction events versus ${opponent.stats.structures}.`);
    }
    if (team.stats.latestNetWorth !== null && opponent.stats.latestNetWorth !== null) {
      advantages.push(`Last captured net-worth snapshots were ${team.stats.latestNetWorth} for ${team.name} and ${opponent.stats.latestNetWorth} for ${opponent.name}; timestamps differ and this is not a full economy curve.`);
    }
    if (team.stats.latestLoadout !== null && opponent.stats.latestLoadout !== null) {
      advantages.push(`Last captured loadout values were ${team.stats.latestLoadout} for ${team.name} and ${opponent.stats.latestLoadout} for ${opponent.name}; these are event snapshots, not a complete item-value timeline.`);
    }
    if (!advantages.length) advantages.push("The CSV confirms the final result, but the selected timeline contains no comparable advantage signal to attribute as a cause.");
    const mistakes = [];
    const disadvantageFight = timeline.find((event, index) => {
      if (event.kind !== "combat" || event.side !== team.side || !Number.isFinite(Number(event.stats.netWorth))) return false;
      const opponentSnapshot = economyAtEvent[index].get(opponent.side);
      return opponentSnapshot && Number(event.stats.netWorth) < opponentSnapshot.netWorth * 0.9;
    });
    if (disadvantageFight) {
      const eventIndex = timeline.indexOf(disadvantageFight);
      const opponentSnapshot = economyAtEvent[eventIndex].get(opponent.side);
      mistakes.push({
        evidence: `${disadvantageFight.occurredAt}: a combat event occurred with actor net worth ${disadvantageFight.stats.netWorth}, below the opponent's latest preceding captured snapshot ${opponentSnapshot.netWorth} (event sequences ${disadvantageFight.sequenceNumber} and ${opponentSnapshot.sequenceNumber}).`,
        remediation: "Review whether the fight was necessary; reset, trade an opposite-side objective, or wait for a numbers/vision advantage. Snapshot timing may differ, so this is a review lead rather than proof the decision was wrong.",
        certainty: "possible review point",
      });
    }
    if (team.stats.objectives < opponent.stats.objectives) {
      mistakes.push({
        evidence: `The timeline records fewer objective-slay events for ${team.name} (${team.stats.objectives}) than ${opponent.name} (${opponent.stats.objectives}).`,
        remediation: "Review lane priority, vision timing, recall synchronization, and whether an opposite-side trade was available before each recorded objective.",
        certainty: "observed difference; cause unverified",
      });
    }
    if (!team.won) {
      mistakes.push({
        evidence: `GRID metadata records ${team.name} as the losing team for this finished, session-valid game.`,
        remediation: "Review the nearest preceding fight, objective, economy snapshot, and structure change together; do not infer a single cause from the final result alone.",
        certainty: "verified outcome; mechanism requires review",
      });
    } else if (!mistakes.length) {
      mistakes.push({
        evidence: `GRID metadata records ${team.name} as the winner; no specific execution error is proven by the available events.`,
        remediation: "Review objective trades, recalls, wave crashes before roams, and item timing for lower-risk alternatives even in a win.",
        certainty: "coaching checklist, not detected error",
      });
    }
    const improvements = team.won
      ? ["Look for objective or structure trades that could reduce risk while preserving the verified win.", ...mistakes.map((mistake) => mistake.remediation)]
      : ["Identify the earliest recorded resource or numbers disadvantage and adjust setup before the next objective.", ...mistakes.map((mistake) => mistake.remediation)];
    return {
      teamId: team.id,
      teamName: team.name,
      side: team.side,
      outcome: team.won ? "win" : "loss",
      observedAdvantages: advantages,
      improvementOpportunities: [...new Set(improvements)],
      mistakes,
    };
  });
  return { ...base, byTeam };
}

export function elapsedGameMinutes(clock) {
  const seconds = clockToSeconds(clock);
  return seconds === null ? null : seconds / 60;
}

function buildSituationalGuidance(timeline) {
  const latestEconomy = new Map();
  const seenItemPlayers = new Set();
  const reportedEconomyStages = new Set();
  return timeline.map((event) => {
    const cues = [];
    const minutes = elapsedGameMinutes(String(event.stats.clock ?? ""));
    const stage = minutes === null ? "stage unavailable"
      : minutes < 14 ? "early game"
        : minutes < 25 ? "mid game" : "late game";
    if (event.side && Number.isFinite(Number(event.stats.netWorth))) {
      latestEconomy.set(event.side, {
        netWorth: Number(event.stats.netWorth),
        sequenceNumber: event.sequenceNumber,
      });
    }
    if (event.side && latestEconomy.has("blue") && latestEconomy.has("red")) {
      const blue = latestEconomy.get("blue");
      const red = latestEconomy.get("red");
      const scale = Math.max(1, blue.netWorth, red.netWorth);
      const relative = (blue.netWorth - red.netWorth) / scale;
      const currentLead = Math.abs(relative) < 0.1 ? null : relative > 0 ? "blue" : "red";
      const stageKey = stage === "stage unavailable" ? "unknown" : stage;
      if (currentLead && !reportedEconomyStages.has(stageKey)) {
        const leader = currentLead;
        reportedEconomyStages.add(stageKey);
        cues.push(`Last available net-worth snapshots indicate ${leader.toUpperCase()} ahead by about ${Math.round(Math.abs(relative) * 100)}% of the larger value; snapshots may be from different event times. ${event.side === leader ? "Protect the lead with vision, safe resets, and a numbers advantage before contesting." : "Avoid an even-number fight without setup; look for a safe opposite-side trade or wait for a respawn/recall window."}`);
      }
    }
    if (event.kind === "combat" && event.stats.alive === false) {
      cues.push(`GRID snapshot marks ${event.player ?? "the acting player"} unavailable${event.stats.respawnClock !== undefined ? ` with respawn clock ${event.stats.respawnClock}` : ""}; reassess team numbers before starting an objective.`);
    }
    if (/respawn/i.test(event.type)) {
      cues.push("A respawn event was recorded; check team numbers and the current objective state before re-entering contested space.");
    }
    const itemOwner = event.player ?? event.side ?? "unknown player";
    if (/purchased-item|acquired-item/i.test(event.type) && !seenItemPlayers.has(itemOwner)) {
      seenItemPlayers.add(itemOwner);
      cues.push(`Item event observed${event.item?.name ? ` (${event.item.name})` : ""}; consider whether the purchase changes the next safe timing window, without assuming item effectiveness.`);
    }
    if (/slay/i.test(event.type)) {
      cues.push("Objective slay observed. No reliable objective timer is inferred from this event; reset, refresh vision, and reassess lane priority for the next setup.");
    }
    if (/destroyTower|destroyTurretPlate|destroyFortifier|destroyNexus/i.test(event.type)) {
      cues.push("Structure or plate event observed; convert the resulting map pressure into a safe reset, vision, or a cross-map trade based on the visible numbers.");
    }
    if (/killed-player|multikilled-player/i.test(event.type) && event.stats.position) {
      cues.push(`Combat event position (${event.stats.position.x}, ${event.stats.position.y}) is available; review nearby objective access and the follow-up wave before committing further.`);
    }
    return cues.length ? {
      sequenceNumber: event.sequenceNumber,
      occurredAt: event.occurredAt,
      eventIndex: event.eventIndex,
      side: event.side,
      stage,
      cues,
      basis: "GRID state observation plus explicitly labeled coaching heuristic; no outcome prediction.",
    } : null;
  }).filter(Boolean);
}

export async function getGridHistoryStatus() {
  try {
    const metadata = await loadMetadata();
    return {
      available: true,
      dataDirectory: metadata.root,
      gameCount: metadata.games.length,
      eligibleGameCount: metadata.games.filter((game) => game.eligible).length,
      note: "Local GRID history only. Raw feeds are streamed and are not included in this response.",
    };
  } catch (error) {
    return {
      available: false,
      dataDirectory: dataDirectory(),
      error: error.message,
      note: "GRID files are not bundled with the app or Vercel deployment. Configure STL_DATA_DIR to enable local replay.",
    };
  }
}

export async function listGridGames({ includeInvalid = false, limit = 100 } = {}) {
  const metadata = await loadMetadata();
  const valid = metadata.games.filter((game) => game.eligible);
  const items = (includeInvalid ? metadata.games : valid)
    .sort((left, right) => String(right.startedAt ?? "").localeCompare(String(left.startedAt ?? ""))
      || right.gameNumber - left.gameNumber)
    .slice(0, Math.max(1, Math.min(2500, Number(limit) || 100)));
  return {
    games: items,
    summary: {
      totalLoLGameRows: metadata.games.length,
      eligibleGameCount: valid.length,
      excludedGameCount: metadata.games.length - valid.length,
      includeInvalid,
    },
    note: "Only finished games with session_valid=true and a GRID winner/team match are eligible for verified outcome analysis.",
  };
}

export async function reconstructGridGame(gameId, championRoles = {}) {
  const metadata = await loadMetadata();
  const selected = metadata.games.find((game) => game.gameId === gameId);
  if (!selected) throw new GridHistoryError(404, "GRID game ID was not found in meta/games.csv.");
  const series = metadata.seriesById.get(selected.seriesId);
  const feedPath = join(metadata.root, "lol", `events_${selected.seriesId}_grid.jsonl.zst`);
  if (!series || !existsSync(feedPath)) throw new GridHistoryError(404, `GRID event feed is missing for series ${selected.seriesId}.`);
  if (basename(feedPath) !== `events_${selected.seriesId}_grid.jsonl.zst`) {
    throw new GridHistoryError(400, "GRID event feed path is invalid.");
  }
  const roster = await loadRoster(metadata.root, gameId, championRoles);
  const child = spawn("zstd", ["-dc", feedPath], { stdio: ["ignore", "pipe", "pipe"] });
  const childExit = new Promise((resolveExit) => {
    child.once("error", (error) => resolveExit({ error }));
    child.once("close", (code, signal) => resolveExit({ code, signal }));
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = `${stderr}${chunk}`.slice(-8192); });
  const streamStats = { uncompressedBytes: 0, maxBufferedCharacters: 0, maxLineCharacters: 0, envelopesRead: 0 };
  const timeline = [];
  const telemetryRecords = [];
  const goldSnapshotsByTime = new Map();
  let selectedGameState = null;
  let selectedGameSnapshotAvailable = false;
  const playerStates = new Map();
  const recentDeaths = new Map();
  const isSelectedGame = (game) => String(game?.id ?? "") === selected.gameId
    || Number(game?.sequenceNumber) === selected.gameNumber;
  let lineNumber = 0;
  try {
    for await (const line of streamJsonLines(child.stdout, streamStats, feedPath)) {
      lineNumber += 1;
      if (!line.trim()) continue;
      streamStats.envelopesRead += 1;
      let envelope;
      try {
        envelope = JSON.parse(line);
      } catch (error) {
        throw new GridHistoryError(422, `GRID series ${selected.seriesId}, ${feedPath}, line ${lineNumber}: invalid JSONL: ${error.message}`);
      }
      if (String(envelope.seriesId ?? selected.seriesId) !== selected.seriesId || !Array.isArray(envelope.events)) {
        throw new GridHistoryError(422, `GRID series ${selected.seriesId}, ${feedPath}, line ${lineNumber}: invalid envelope seriesId/events.`);
      }
      telemetryRecords.push({
        source: basename(feedPath),
        lineNumber,
        seriesId: String(envelope.seriesId ?? selected.seriesId),
        sequenceNumber: Number(envelope.sequenceNumber),
        occurredAt: String(envelope.occurredAt ?? ""),
        occurredMs: Date.parse(String(envelope.occurredAt ?? "")),
        gameId: (() => {
          for (const event of envelope.events) {
            for (const entity of [event?.actor, event?.target]) {
              if (entity?.type === "game" && entity.state?.id != null) return String(entity.state.id);
            }
          }
          return null;
        })(),
        gameNumber: (() => {
          for (const event of envelope.events) {
            for (const entity of [event?.actor, event?.target]) {
              if (entity?.type === "game" && typeof entity.state?.sequenceNumber === "number") return entity.state.sequenceNumber;
            }
          }
          return null;
        })(),
        events: envelope.events,
      });
      for (let eventIndex = 0; eventIndex < envelope.events.length; eventIndex += 1) {
        const event = envelope.events[eventIndex];
        if (event.includesFullState === true && event.seriesState) {
          const fullGame = (event.seriesState.games ?? []).find(isSelectedGame);
          if (fullGame) {
            selectedGameState = clone(fullGame);
            selectedGameSnapshotAvailable = true;
            mergeGamePlayers(playerStates, selectedGameState);
            const goldSnapshot = fullStateTeamGoldSnapshot(selectedGameState);
            if (goldSnapshot) goldSnapshotsByTime.set(goldSnapshot.timeSec, goldSnapshot);
          }
        } else if (event.seriesStateDelta) {
          for (const changedGame of event.seriesStateDelta.games ?? []) {
            if (isSelectedGame(changedGame)) {
              selectedGameState = mergeGridDelta(selectedGameState, changedGame);
              mergeGamePlayers(playerStates, changedGame);
            }
          }
        }
        if (!eventMatchesGame(event, selected)) continue;
        const mergedEvent = {
          ...event,
          actor: mergeEventEntity(playerStates, event.actor),
          target: mergeEventEntity(playerStates, event.target),
        };
        if (!eventIsRelevant(event.type)) continue;
        if (/^game-respawned-player$/i.test(String(event.type))) {
          timeline.push(normalizeRespawnEvent(envelope, mergedEvent, eventIndex, selected, roster, recentDeaths, playerStates));
          continue;
        }
        const timelineEvent = normalizeTimelineEvent(envelope, mergedEvent, eventIndex, selected, roster);
        if (/^player-killed-player$/i.test(timelineEvent.type)) {
          const victimId = eventPlayerId(mergedEvent.target, roster);
          if (victimId && timelineEvent.timeSec !== null) recentDeaths.set(victimId, timelineEvent.timeSec);
        }
        timeline.push(timelineEvent);
      }
    }
    const exit = await childExit;
    if (exit.error) throw new GridHistoryError(503, `Unable to start zstd for GRID series ${selected.seriesId} at ${feedPath}: ${exit.error.message}`);
    if (exit.code !== 0) {
      throw new GridHistoryError(422, `Unable to decompress GRID series ${selected.seriesId} at ${feedPath}: ${stderr.trim() || `zstd exited with ${exit.code ?? exit.signal}`}`);
    }
  } catch (error) {
    child.kill("SIGTERM");
    if (error instanceof GridHistoryError) throw error;
    throw new GridHistoryError(422, `GRID series ${selected.seriesId}, ${feedPath}${lineNumber ? `, line ${lineNumber}` : ""}: ${error.message}`);
  }
  timeline.sort((left, right) => left.sequenceNumber - right.sequenceNumber || left.eventIndex - right.eventIndex);
  const review = reviewAnalysis(selected, timeline);
  const situationalGuidance = buildSituationalGuidance(timeline);
  const cuesByEvent = new Map(situationalGuidance.map((entry) => [`${entry.sequenceNumber}:${entry.eventIndex}`, entry.cues]));
  for (const event of timeline) event.coachingCues = cuesByEvent.get(`${event.sequenceNumber}:${event.eventIndex}`) ?? [];
  review.situationalGuidance = situationalGuidance;
  const draftPickEvents = timeline.filter((event) => event.kind === "draft" && /team-picked-character/i.test(event.type));
  const picks = picksFromRoster(roster).map((pick) => {
    const draftEvent = draftPickEvents.find((event) => String(event.teamId) === String(pick.teamId)
      && normalizeChampion(event.target) === normalizeChampion(pick.character));
    return { ...pick, slot: draftEvent?.draftSlot ?? null };
  });
  const inventories = inventoryFromTimeline(timeline, roster);
  const kills = timeline.filter((event) => event.kind === "combat").map((event) => ({
    timeSec: event.timeSec,
    eventIndex: event.eventIndex,
    sequenceNumber: event.sequenceNumber,
    type: event.type,
    killerId: event.playerId,
    killerTeamId: event.teamId,
    killerRole: event.role,
    killerPos: event.killerPos,
    victimId: event.targetPlayerId,
    victimTeamId: event.targetTeamId,
    victimRole: event.targetRole,
    victimPos: event.victimPos,
    distanceUnits: event.distanceUnits,
  }));
  const objectives = timeline.filter((event) => event.kind === "objective").map((event) => ({
    type: event.type,
    timeSec: event.timeSec,
    eventIndex: event.eventIndex,
    sequenceNumber: event.sequenceNumber,
    playerId: event.playerId,
    teamId: event.teamId,
    pos: event.position,
  }));
  const structures = timeline.filter((event) => event.kind === "structure").map((event) => ({
    type: event.type,
    timeSec: event.timeSec,
    eventIndex: event.eventIndex,
    sequenceNumber: event.sequenceNumber,
    playerId: event.playerId,
    teamId: event.teamId,
    pos: event.position,
  }));
  const historyGame = {
    ...selected,
    outcomeVerified: selected.eligible,
    picks,
    kills,
    objectives,
    structures,
    positionTracks: sampledPositions(timeline),
    ...inventories,
  };
  const mistakeAnalysis = analyzeGame(historyGame, championRoles, profilesByTeam);
  const empiricalIndex = await loadEmpiricalIndex(metadata.root);
  const compositionRates = Object.fromEntries(selected.teams.map((team) => [team.id,
    draftCompositionWinRate(empiricalIndex, picks.filter((pick) => pick.teamId === team.id), championRoles)]));
  const currentGameInventory = inventories.finalInventory.map((entry) => ({ ...entry, gameId: selected.gameId }));
  review.mistakeAnalysis = mistakeAnalysis;
  review.empiricalRates = {
    draftComposition: compositionRates,
    fullItemCompletion: fullItemWinRate(empiricalIndex, currentGameInventory, championRoles),
    gankSuccess: gankSuccessRate(empiricalIndex, kills, picks, championRoles),
  };
  const winner = selected.eligible ? selected.teams.find((team) => team.id === selected.winnerTeamId) : null;
  return {
    game: {
      ...selected,
      winner: winner ? { id: winner.id, name: winner.name, side: winner.side } : null,
      outcomeVerified: selected.eligible,
    },
    series: { seriesId: selected.seriesId, eventFile: basename(feedPath) },
    rosterAvailable: roster.available,
    dataAvailability: mistakeAnalysis.dataAvailability,
    roleMetadataLimit: "GRID roster metadata contains no lane field; roles are inferred only when the curated champion map has exactly one role. Flex/ambiguous picks remain unassigned.",
    goldSnapshots: [...goldSnapshotsByTime.values()].sort((left, right) => left.timeSec - right.timeSec),
    goldSnapshotSource: "GRID full-state cumulative team gold",
    timeline,
    telemetryRecords,
    analysis: review,
    stream: {
      envelopesRead: streamStats.envelopesRead,
      relevantEvents: timeline.length,
      uncompressedBytesRead: streamStats.uncompressedBytes,
      maxBufferedCharacters: streamStats.maxBufferedCharacters,
      maxLineCharacters: streamStats.maxLineCharacters,
      maxJsonlLineCharacters: MAX_JSONL_LINE_CHARACTERS,
      partialStateMerged: selectedGameState !== null,
      fullSnapshotAvailable: selectedGameSnapshotAvailable,
      memoryNote: "Decompression is streamed with a 32 Mi-character JSONL line cap; retained state is limited to this game's timeline, current game snapshot, and compact full-state team gold snapshots.",
    },
  };
}

export function clearGridHistoryCacheForTests() {
  metadataCache.clear();
}