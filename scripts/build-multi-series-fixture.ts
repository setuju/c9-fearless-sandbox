import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Decompress } from 'fzstd';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GRID = process.env.STL_DATA_DIR ?? join(homedir(), 'saturumah/grid-starter');
const PROFILE_TEAM_ID = '53165';
const PROFILE_TEAM_NAME = 'Karmine Corp';
const PROFILE_SERIES = [
  ['2759614', '2025-01-18'],
  ['2759883', '2025-01-19'],
  ['2760297', '2025-01-20'],
  ['2748706', '2025-01-25'],
  ['2748710', '2025-01-26'],
  ['2748715', '2025-01-27'],
  ['2748721', '2025-02-01'],
  ['2748724', '2025-02-02'],
] as const;
const SCENARIO_SERIES: readonly [string, string, string] = ['2765819', '2025-02-16', 'Team Vitality'];
const ROLE_NAMES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
const DRAFT_EVENT_TYPES = new Map([
  ['team-picked-character', 'pick'],
  ['team-banned-character', 'ban'],
]);

type CsvRow = Record<string, string>;
type GameMetadata = {
  id: string;
  seriesId: string;
  number: number;
  startedAt: string;
  finished: boolean;
  sessionValid: boolean;
  teams: string[];
  teamNames: Record<string, string>;
  sides: Record<string, string>;
  winnerTeamId: string;
  patch: string;
};
type DraftAction = { slot: number; type: string; drafterId: string; character: string };
type CapturedAction = {
  deltaGameId: string;
  gameNumber: number;
  action: DraftAction;
  side: string;
  lineNumber: number;
};
type FullStateGame = { id: string; sequenceNumber: number; draftActions: DraftAction[]; players: any[] };
type GameTelemetry = {
  kills: any[];
  objectives: any[];
  positionTracks: any[];
  winnerTeamIds: Set<string>;
  players: any[];
  inventoryByPlayer: Map<string, any>;
};
type FeedResult = {
  sessionIds: Set<string>;
  finalSnapshot: { id: string; finished: boolean; games: FullStateGame[] } | null;
  actionRecords: CapturedAction[];
  skipLog: Array<Record<string, unknown>>;
  telemetryBySequence: Map<number, GameTelemetry>;
  itemNameById: Map<string, string>;
  gameSequenceById: Map<string, number>;
};

function parseCsv(contents: string, filePath: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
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
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && contents[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error(`${filePath}: unterminated quoted CSV field.`);
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) throw new Error(`${filePath}: CSV has no header row.`);

  const headers = rows.shift()!;
  if (headers[0]?.startsWith('\uFEFF')) headers[0] = headers[0].slice(1);
  if (new Set(headers).size !== headers.length || headers.some((header) => !header)) {
    throw new Error(`${filePath}: CSV header contains empty or duplicate columns.`);
  }

  return rows.map((values, rowIndex) => {
    if (values.length !== headers.length) {
      throw new Error(`${filePath}: row ${rowIndex + 2} has ${values.length} fields; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
  });
}

async function loadCsv(relativePath: string): Promise<CsvRow[]> {
  const filePath = join(GRID, relativePath);
  try {
    return parseCsv(await readFile(filePath, 'utf8'), filePath);
  } catch (error) {
    throw new Error(`${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function required(value: unknown, label: string): string {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label} is missing.`);
  return text;
}

function indexSeriesRows(rows: CsvRow[], selectedIds: Set<string>): Map<string, CsvRow> {
  const result = new Map<string, CsvRow>();
  for (const row of rows) {
    const id = required(row.series_id, 'series_id');
    if (!selectedIds.has(id)) continue;
    if (result.has(id)) throw new Error(`lol/series.csv contains duplicate series ${id}.`);
    result.set(id, row);
  }
  for (const id of selectedIds) {
    if (!result.has(id)) throw new Error(`lol/series.csv does not contain selected series ${id}.`);
  }
  return result;
}

function validateSeriesSelection(rows: Map<string, CsvRow>): void {
  const selectedIds: string[] = PROFILE_SERIES.map(([id]) => id);
  if (selectedIds.includes(SCENARIO_SERIES[0])) {
    throw new Error('The held-out series must not appear in the profile series list.');
  }

  let previousDate = '';
  for (const [id, expectedDate] of PROFILE_SERIES) {
    const row = rows.get(id)!;
    const date = required(row.scheduled_start, `series ${id} scheduled_start`).slice(0, 10);
    if (date !== expectedDate) throw new Error(`Series ${id} date ${date} did not match expected ${expectedDate}.`);
    if (previousDate && date <= previousDate) throw new Error(`Profile series ${id} is not in chronological order.`);
    if (!row.teams?.includes(PROFILE_TEAM_NAME)) throw new Error(`Series ${id} does not list ${PROFILE_TEAM_NAME}.`);
    previousDate = date;
  }

  const scenario = rows.get(SCENARIO_SERIES[0])!;
  const scenarioDate = required(scenario.scheduled_start, `series ${SCENARIO_SERIES[0]} scheduled_start`).slice(0, 10);
  if (scenarioDate !== SCENARIO_SERIES[1] || scenarioDate <= previousDate) {
    throw new Error(`Held-out series ${SCENARIO_SERIES[0]} is not later than every profile series.`);
  }
  if (!scenario.teams?.includes(PROFILE_TEAM_NAME) || !scenario.teams.includes(SCENARIO_SERIES[2])) {
    throw new Error(`Held-out series ${SCENARIO_SERIES[0]} must be ${PROFILE_TEAM_NAME} vs ${SCENARIO_SERIES[2]}.`);
  }
}

function buildGameMetadata(rows: CsvRow[], selectedIds: Set<string>): {
  byId: Map<string, GameMetadata>;
  bySeries: Map<string, GameMetadata[]>;
} {
  const byId = new Map<string, GameMetadata>();
  const bySeries = new Map<string, GameMetadata[]>();
  for (const row of rows) {
    const seriesId = required(row.series_id, 'meta/games.csv series_id');
    if (!selectedIds.has(seriesId)) continue;

    const id = required(row.game_id, `series ${seriesId} game_id`);
    const number = Number(row.game_number);
    const team1Id = required(row.team1_id, `game ${id} team1_id`);
    const team2Id = required(row.team2_id, `game ${id} team2_id`);
    const team1Name = required(row.team1_name, `game ${id} team1_name`);
    const team2Name = required(row.team2_name, `game ${id} team2_name`);
    const team1Side = required(row.team1_side, `game ${id} team1_side`).toLowerCase();
    const team2Side = required(row.team2_side, `game ${id} team2_side`).toLowerCase();
    const winnerTeamId = required(row.winner_team_id, `game ${id} winner_team_id`);
    const patch = required(row.patch, `game ${id} patch`);
    if (!Number.isInteger(number) || number < 1 || team1Id === team2Id) {
      throw new Error(`meta/games.csv has an invalid game record for ${seriesId}/${id}.`);
    }
    if (![team1Id, team2Id].includes(winnerTeamId)) {
      throw new Error(`meta/games.csv has a winner outside the teams for game ${id}.`);
    }
    if (!['blue', 'red'].includes(team1Side) || !['blue', 'red'].includes(team2Side) || team1Side === team2Side) {
      throw new Error(`meta/games.csv has invalid team sides for game ${id}.`);
    }

    const metadata: GameMetadata = {
      id,
      seriesId,
      number,
      startedAt: String(row.started_at ?? ''),
      finished: String(row.finished).toLowerCase() === 'true',
      sessionValid: String(row.session_valid).toLowerCase() === 'true',
      teams: [team1Id, team2Id],
      teamNames: { [team1Id]: team1Name, [team2Id]: team2Name },
      sides: { [team1Id]: team1Side, [team2Id]: team2Side },
      winnerTeamId,
      patch,
    };
    if (byId.has(id)) throw new Error(`meta/games.csv has duplicate game_id ${id}.`);
    byId.set(id, metadata);
    const games = bySeries.get(seriesId) ?? [];
    games.push(metadata);
    bySeries.set(seriesId, games);
  }

  for (const seriesId of selectedIds) {
    const games = (bySeries.get(seriesId) ?? []).sort((left, right) => left.number - right.number);
    if (!games.length) throw new Error(`meta/games.csv has no games for selected series ${seriesId}.`);
    if (games.some((game, index) => game.number !== index + 1)) {
      throw new Error(`meta/games.csv game numbers are not contiguous for series ${seriesId}.`);
    }
    const first = games[0];
    if (!first.teams.includes(PROFILE_TEAM_ID) || first.teamNames[PROFILE_TEAM_ID] !== PROFILE_TEAM_NAME) {
      throw new Error(`meta/games.csv does not map ${PROFILE_TEAM_NAME} (${PROFILE_TEAM_ID}) in series ${seriesId}.`);
    }
    for (const game of games) {
      if (game.teams.length !== first.teams.length || game.teams.some((teamId) => !first.teams.includes(teamId))) {
        throw new Error(`meta/games.csv has inconsistent team IDs in series ${seriesId}.`);
      }
    }
  }

  const scenarioGames = bySeries.get(SCENARIO_SERIES[0])!;
  if (!scenarioGames[0].teams.includes(PROFILE_TEAM_ID) ||
      !scenarioGames[0].teamNames[scenarioGames[0].teams.find((id) => id !== PROFILE_TEAM_ID)!]?.includes(SCENARIO_SERIES[2])) {
    throw new Error(`meta/games.csv does not map the expected teams in scenario ${SCENARIO_SERIES[0]}.`);
  }
  return { byId, bySeries };
}

function normalizedName(value: unknown): string {
  return String(value ?? '').toLocaleLowerCase('en-US').replace(/[^a-z0-9]/g, '');
}

function buildRosterIndex(rows: CsvRow[], selectedIds: Set<string>): {
  byPlayer: Map<string, { playerId: string; teamId: string; side: string; character: string }>;
  byChampion: Map<string, { playerId: string; teamId: string; side: string; character: string }>;
} {
  const byPlayer = new Map<string, { playerId: string; teamId: string; side: string; character: string }>();
  const byChampion = new Map<string, { playerId: string; teamId: string; side: string; character: string }>();
  for (const row of rows) {
    const seriesId = String(row.series_id ?? '');
    if (!selectedIds.has(seriesId)) continue;
    const gameId = String(row.game_id ?? '');
    const playerId = String(row.player_id ?? '');
    const teamId = String(row.team_id ?? '');
    const character = String(row.character_name ?? '').trim();
    if (!gameId || !playerId || !teamId || !character) continue;
    const item = {
      playerId,
      teamId,
      side: String(row.side ?? '').toLowerCase(),
      character,
    };
    byPlayer.set(`${seriesId}:${gameId}:${playerId}`, item);
    byChampion.set(`${seriesId}:${gameId}:${normalizedName(character)}`, item);
  }
  return { byPlayer, byChampion };
}

function gameEnrichment(
  game: GameMetadata,
  actions: DraftAction[],
  feed: FeedResult,
  roster: ReturnType<typeof buildRosterIndex>,
  championRoles: Record<string, any>,
): Record<string, unknown> {
  const telemetry = feed.telemetryBySequence.get(game.number) ?? {
    kills: [], objectives: [], positionTracks: [], winnerTeamIds: new Set<string>(), players: [], inventoryByPlayer: new Map(),
  };
  const teamBySide = Object.fromEntries(game.teams.map((teamId) => [game.sides[teamId], teamId]));
  const teamFor = (side: unknown, playerId: unknown): string | null => {
    const id = String(playerId ?? '');
    return teamBySide[String(side ?? '').toLowerCase()]
      ?? roster.byPlayer.get(`${game.seriesId}:${game.id}:${id}`)?.teamId
      ?? null;
  };
  const finalState = feed.finalSnapshot?.games.find((snapshot) => snapshot.sequenceNumber === game.number);
  const rosterPlayers = [...roster.byPlayer.entries()]
    .filter(([key]) => key.startsWith(`${game.seriesId}:${game.id}:`))
    .map(([, entry]) => entry);
  const statePlayers = finalState?.players ?? telemetry.players ?? [];
  const finalInventory = rosterPlayers.length
    ? rosterPlayers.map((rosterEntry) => {
      const stateEntry = statePlayers.find((candidate: any) => String(stateOf(candidate).id ?? candidate?.id ?? '') === rosterEntry.playerId);
      const player = stateOf(stateEntry);
      const stateItems = player?.game?.inventory?.items ?? player?.inventory?.items ?? [];
      const trackedItems = telemetry.inventoryByPlayer.get(rosterEntry.playerId)?.items;
      const items = stateItems.length
        ? stateItems
        : [...(trackedItems?.values?.() ?? [])];
      const usableItems = items.filter((item: any) => String(item?.id ?? ''));
      const itemIds = usableItems.map((item: any) => String(item.id));
      const itemNames = usableItems.map((item: any) => {
        const id = String(item?.id ?? '');
        const name = String(item?.name ?? feed.itemNameById.get(id) ?? '').trim();
        return name || null;
      });
      const timeSec = clockSeconds(player?.game?.clock ?? player?.clock);
      return {
        playerId: rosterEntry.playerId,
        teamId: rosterEntry.teamId,
        itemIds,
        itemNames,
        ...(timeSec === null ? {} : { timeSec }),
      };
    })
    : statePlayers.map((entry: any) => {
      const player = stateOf(entry);
      const playerId = String(player?.id ?? entry?.id ?? '');
      const items = player?.game?.inventory?.items ?? player?.inventory?.items ?? [];
      return {
        playerId: playerId || null,
        teamId: String(player?.team?.id ?? player?.teamId ?? '') || null,
        itemIds: items.map((item: any) => String(item?.id ?? '')).filter(Boolean),
        itemNames: items.map((item: any) => String(item?.name ?? '').trim() || null),
      };
    }).filter((entry: any) => entry.playerId);
  const winners = [...telemetry.winnerTeamIds];
  if (winners.some((teamId) => teamId !== game.winnerTeamId)) {
    throw new Error(`GRID winner event disagrees with meta/games.csv for ${game.seriesId}/${game.id}: ${winners.join(', ')} vs ${game.winnerTeamId}.`);
  }
  const seenKills = new Set<string>();
  const kills = telemetry.kills.filter((kill) => {
    const key = `${kill.killerId}:${kill.victimId}:${Math.floor(kill.timeSec)}`;
    if (seenKills.has(key)) return false;
    seenKills.add(key);
    return true;
  });

  return {
    seriesId: game.seriesId,
    gameNumber: game.number,
    teams: game.teams,
    sides: game.sides,
    winnerTeamId: game.winnerTeamId,
    patch: game.patch,
    finished: game.finished,
    sessionValid: game.sessionValid,
    picks: actions.filter((action) => action.type === 'pick').map((action) => {
      const rosterEntry = roster.byChampion.get(`${game.seriesId}:${game.id}:${normalizedName(action.character)}`);
      const roles = championRoles[action.character]?.roles ?? [];
      return {
        teamId: action.drafterId,
        side: game.sides[action.drafterId],
        character: action.character,
        slot: action.slot,
        playerId: rosterEntry?.playerId ?? null,
        role: roles.length === 1 ? roles[0] : null,
      };
    }),
    kills: kills.map((kill) => ({
      timeSec: kill.timeSec,
      killerId: kill.killerId,
      killerTeamId: teamFor(kill.killerSide, kill.killerId),
      killerPos: kill.killerPos,
      victimId: kill.victimId,
      victimTeamId: teamFor(kill.victimSide, kill.victimId),
      victimPos: kill.victimPos,
      distanceUnits: kill.distanceUnits,
    })),
    finalInventory: finalInventory.map((entry: any) => ({
      ...entry,
      teamId: entry.teamId || null,
      itemNames: entry.itemNames.map((name: string | null, index: number) => (
        name ?? feed.itemNameById.get(entry.itemIds[index]) ?? null
      )),
    })),
    objectives: telemetry.objectives.map((objective) => ({
      type: objective.type,
      timeSec: objective.timeSec,
      playerId: objective.playerId,
      teamId: teamFor(objective.side, objective.playerId),
      pos: objective.pos,
    })),
    positionTracks: telemetry.positionTracks.map((track) => ({
      timeSec: track.timeSec,
      playerId: track.playerId,
      teamId: teamFor(track.side, track.playerId),
      x: track.x,
      y: track.y,
    })),
  };
}

function extractDraftRecord(
  event: any,
  seriesId: string,
  feedPath: string,
  lineNumber: number,
  teamIds: Set<string>,
): { deltaGameId: string; gameNumber: number; action: DraftAction; side: string } | null {
  const actionType = DRAFT_EVENT_TYPES.get(event?.type);
  if (!actionType) return null;

  const context = `${seriesId} ${feedPath} line ${lineNumber}`;
  const fail = (message: string): never => { throw new Error(`${context}: ${message}`); };
  const actorId = String(event?.actor?.state?.id ?? '');
  const actorSide = String(event?.actor?.state?.side ?? '').toLowerCase();
  const eventActorId = String(event?.actor?.id ?? '');
  const character = String(event?.target?.state?.name ?? '').trim();
  if (!actorId || actorId !== eventActorId) fail('draft actor is missing or disagrees with actor.state.id.');
  if (!['blue', 'red'].includes(actorSide)) fail('draft actor is missing a valid actor.state.side.');
  if (!character) fail('draft target is missing target.state.name.');

  const delta = event?.seriesStateDelta;
  if (!delta || String(delta.id ?? '') !== seriesId || !Array.isArray(delta.games) || !delta.games.length) {
    fail('draft event is missing its matching seriesStateDelta games.');
  }

  const seriesState = event?.seriesState;
  if (String(seriesState?.id ?? '') !== seriesId || !Array.isArray(seriesState?.games)) {
    fail('draft event is missing its matching seriesState games.');
  }

  const matches: Array<{ deltaGameId: string; gameNumber: number; action: DraftAction }> = [];
  for (const deltaGame of delta.games) {
    const gameId = String(deltaGame?.id ?? '');
    if (!gameId) fail('seriesStateDelta game is missing its game ID.');
    if (!Array.isArray(deltaGame.draftActions)) fail(`game ${gameId} is missing draftActions.`);

    for (const draft of deltaGame.draftActions) {
      const slot = Number(draft?.sequenceNumber);
      const type = String(draft?.type ?? '').toLowerCase();
      const drafterId = String(draft?.drafter?.id ?? '');
      const draftableName = String(draft?.draftable?.name ?? '').trim();
      if (!Number.isInteger(slot) || slot < 1 || !['pick', 'ban'].includes(type) ||
          !drafterId || !draftableName || !teamIds.has(drafterId)) {
        fail(`authoritative draft record in game ${gameId} is incomplete.`);
      }
      if (type === actionType && drafterId === actorId && draftableName === character) {
        const exactStateMatches = seriesState.games.filter((stateGame: any) => String(stateGame?.id ?? '') === gameId);
        const stateMatches = exactStateMatches.length ? exactStateMatches : seriesState.games.filter((stateGame: any) =>
          stateGame?.draftActions?.some((stateAction: any) =>
            Number(stateAction?.sequenceNumber) === slot &&
            String(stateAction?.type ?? '').toLowerCase() === type &&
            String(stateAction?.drafter?.id ?? '') === drafterId &&
            String(stateAction?.draftable?.name ?? '').trim() === draftableName,
          ),
        );
        if (stateMatches.length !== 1) {
          fail(`delta game ${gameId} mapped to ${stateMatches.length} event-state games.`);
        }
        const gameNumber = Number(stateMatches[0].sequenceNumber);
        if (!Number.isInteger(gameNumber) || gameNumber < 1) fail(`event-state game ${gameId} has an invalid sequence number.`);
        if (!Array.isArray(stateMatches[0].draftActions) || !stateMatches[0].draftActions.some((stateAction: any) =>
          Number(stateAction?.sequenceNumber) === slot &&
          String(stateAction?.type ?? '').toLowerCase() === type &&
          String(stateAction?.drafter?.id ?? '') === drafterId &&
          String(stateAction?.draftable?.name ?? '').trim() === draftableName,
        )) {
          fail(`delta action in game ${gameId} is absent from its event-state game.`);
        }
        matches.push({ deltaGameId: gameId, gameNumber, action: { slot, type, drafterId, character: draftableName } });
      }
    }
  }

  if (matches.length !== 1) fail(`expected one matching authoritative draft action, found ${matches.length}.`);
  const [{ deltaGameId, gameNumber, action }] = matches;
  return { deltaGameId, gameNumber, action, side: actorSide };
}

function stateOf(entity: any): any {
  return entity?.state && typeof entity.state === 'object' ? entity.state : {};
}

function positionOf(value: any): { x: number; y: number } | null {
  const position = value?.position ?? value?.game?.position;
  const x = Number(position?.x);
  const y = Number(position?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function clockSeconds(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const parts = value.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!parts) return null;
  return parts[3] === undefined
    ? Number(parts[1]) * 60 + Number(parts[2])
    : Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

function eventGameNumber(event: any, result: FeedResult): number | null {
  const actor = stateOf(event?.actor);
  const target = stateOf(event?.target);
  const candidates = [actor.game, target.game, ...(event?.seriesState?.games ?? []), ...(event?.seriesStateDelta?.games ?? [])];
  for (const game of candidates) {
    const sequence = Number(game?.sequenceNumber);
    if (Number.isInteger(sequence) && sequence > 0) {
      const id = String(game?.id ?? '');
      if (id) result.gameSequenceById.set(id, sequence);
      return sequence;
    }
    const id = String(game?.id ?? '');
    if (id && result.gameSequenceById.has(id)) return result.gameSequenceById.get(id)!;
  }
  return null;
}

function telemetryFor(result: FeedResult, sequenceNumber: number): GameTelemetry {
  let telemetry = result.telemetryBySequence.get(sequenceNumber);
  if (!telemetry) {
    telemetry = {
      kills: [], objectives: [], positionTracks: [], winnerTeamIds: new Set(), players: [], inventoryByPlayer: new Map(),
    };
    result.telemetryBySequence.set(sequenceNumber, telemetry);
  }
  return telemetry;
}

function captureTelemetry(
  event: any,
  envelope: any,
  result: FeedResult,
  startedAtBySequence: Map<number, string>,
): void {
  const sequenceNumber = eventGameNumber(event, result);
  const type = String(event?.type ?? '');
  const actor = stateOf(event?.actor);
  const target = stateOf(event?.target);
  const actorGame = actor.game ?? {};
  const targetGame = target.game ?? {};
  const telemetry = sequenceNumber ? telemetryFor(result, sequenceNumber) : null;
  const actorId = String(actor.id ?? event?.actor?.id ?? '');
  const targetId = String(target.id ?? event?.target?.id ?? '');
  const side = String(actor.side ?? '').toLowerCase();
  const gameStartedAt = actorGame.startedAt ?? startedAtBySequence.get(sequenceNumber ?? -1);
  const startTime = Number.isFinite(Date.parse(String(gameStartedAt ?? '')))
    ? Date.parse(String(gameStartedAt))
    : null;
  const occurredAt = Number.isFinite(Date.parse(String(envelope?.occurredAt ?? '')))
    ? Date.parse(String(envelope.occurredAt))
    : null;
  const timeSec = clockSeconds(actorGame.clock ?? targetGame.clock)
    ?? (startTime !== null && occurredAt !== null ? Math.max(0, Math.round((occurredAt - startTime) / 1000)) : null);

  const itemId = String(target.id ?? target.item?.id ?? '');
  const itemName = String(target.name ?? target.item?.name ?? '').trim();
  if (itemId && itemName && /item/i.test(type)) result.itemNameById.set(itemId, itemName);
  for (const item of actorGame.inventory?.items ?? []) {
    const id = String(item?.id ?? '');
    const name = String(item?.name ?? '').trim();
    if (id && name) result.itemNameById.set(id, name);
  }
  for (const item of targetGame.inventory?.items ?? []) {
    const id = String(item?.id ?? '');
    const name = String(item?.name ?? '').trim();
    if (id && name) result.itemNameById.set(id, name);
  }

  if (telemetry && actorId && /item/i.test(type)) {
    const previous = telemetry.inventoryByPlayer.get(actorId) ?? {
      playerId: actorId,
      teamId: String(actor.teamId ?? actor.team?.id ?? '') || null,
      side: String(actor.side ?? '').toLowerCase() || null,
      items: new Map(),
    };
    const targetItemId = String(target.id ?? '');
    const targetItemName = String(target.name ?? result.itemNameById.get(targetItemId) ?? '').trim() || null;
    const quantity = Number(target.quantity);
    if (targetItemId && /purchased|acquired|pickedup/i.test(type)) {
      previous.items.set(targetItemId, {
        id: targetItemId,
        name: targetItemName ?? previous.items.get(targetItemId)?.name ?? null,
        quantity: Number.isFinite(quantity) && quantity > 0
          ? quantity
          : (previous.items.get(targetItemId)?.quantity ?? 0) + 1,
      });
    } else if (targetItemId && /sold|lost/i.test(type)) {
      const priorItem = previous.items.get(targetItemId);
      if (priorItem) {
        if (Number.isFinite(quantity) && quantity > 0) priorItem.quantity = quantity;
        else if (priorItem.quantity > 1) priorItem.quantity -= 1;
        else previous.items.delete(targetItemId);
      }
    }
    if (targetItemId) telemetry.inventoryByPlayer.set(actorId, previous);
  }

  if (!telemetry || timeSec === null) return;
  if (/^player-(killed|multikilled)-player$/i.test(type)) {
    const killerPos = positionOf(actor);
    const victimPos = positionOf(target);
    const distanceUnits = killerPos && victimPos
      ? Math.hypot(killerPos.x - victimPos.x, killerPos.y - victimPos.y)
      : null;
    telemetry.kills.push({
      timeSec,
      killerId: actorId || null,
      killerSide: side || null,
      killerPos,
      victimId: targetId || null,
      victimSide: String(target.side ?? '').toLowerCase() || null,
      victimPos,
      distanceUnits,
    });
  }
  if (/^player-completed-slay/i.test(type)) {
    telemetry.objectives.push({
      type,
      timeSec,
      playerId: actorId || null,
      side: side || null,
      pos: positionOf(actor),
      targetName: String(target.name ?? '').trim() || null,
    });
  }
  if (/^player-completed-increaseLevel$/i.test(type) && actorId) {
    const pos = positionOf(actor);
    if (pos) {
      const bucket = Math.floor(timeSec / 30);
      if (!telemetry.positionTracks.some((track) => track.playerId === actorId && Math.floor(track.timeSec / 30) === bucket)) {
        telemetry.positionTracks.push({ timeSec, playerId: actorId, side: side || null, x: pos.x, y: pos.y });
      }
    }
  }
  if (/^team-won-game$/i.test(type)) {
    const teamId = String(actor.id ?? event?.actor?.id ?? '');
    if (teamId) telemetry.winnerTeamIds.add(teamId);
  }
}

async function streamDraftFeed(
  seriesId: string,
  teamIds: Set<string>,
  games: GameMetadata[] = [],
): Promise<FeedResult> {
  const feedPath = join(GRID, 'lol', `events_${seriesId}_grid.jsonl.zst`);
  let lineNumber = 0;
  let buffered = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const result: FeedResult = {
    sessionIds: new Set(),
    finalSnapshot: null,
    actionRecords: [],
    skipLog: [],
    telemetryBySequence: new Map(),
    itemNameById: new Map(),
    gameSequenceById: new Map(),
  };
  const startedAtBySequence = new Map(games.map((game) => [game.number, game.startedAt]));
  const fail = (error: unknown): Error => new Error(
    `${seriesId} ${feedPath}${lineNumber ? ` line ${lineNumber}` : ''}: ${error instanceof Error ? error.message : String(error)}`,
  );

  const consumeLine = (line: string): void => {
    lineNumber += 1;
    if (!line.trim()) return;
    let envelope: any;
    try {
      envelope = JSON.parse(line);
    } catch (error) {
      throw new Error(`invalid JSONL envelope: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (String(envelope?.seriesId ?? '') !== seriesId || !Array.isArray(envelope?.events)) {
      throw new Error('envelope has a mismatched seriesId or missing events array.');
    }
    for (const event of envelope.events) {
      if (event?.includesFullState === true) {
        const state = event.seriesState;
        if (!state) {
          result.skipLog.push({
            seriesId,
            lineNumber,
            eventType: String(event?.type ?? 'unknown'),
            reasonCode: 'FULL_STATE_EVENT_WITHOUT_SERIES_STATE',
          });
        } else {
          const stateId = String(state.id ?? '');
          if (!stateId) throw new Error('includesFullState seriesState is missing its ID.');
          result.sessionIds.add(stateId);
          if (!Array.isArray(state.games)) {
            result.skipLog.push({
              seriesId,
              lineNumber,
              eventType: String(event?.type ?? 'unknown'),
              reasonCode: 'FULL_STATE_SERIES_STATE_WITHOUT_GAMES',
            });
          } else {
            const games = state.games.map((game: any) => {
              const id = String(game?.id ?? '');
              const sequenceNumber = Number(game?.sequenceNumber);
              if (!id || !Number.isInteger(sequenceNumber) || sequenceNumber < 1 || !Array.isArray(game?.draftActions)) {
                throw new Error('includesFullState seriesState contains an incomplete game record.');
              }
              const draftActions = game.draftActions.map((draft: any) => {
                const slot = Number(draft?.sequenceNumber);
                const type = String(draft?.type ?? '').toLowerCase();
                const drafterId = String(draft?.drafter?.id ?? '');
                const character = String(draft?.draftable?.name ?? '').trim();
                if (!Number.isInteger(slot) || slot < 1 || !['pick', 'ban'].includes(type) ||
                    !teamIds.has(drafterId) || !character) {
                  throw new Error(`includesFullState game ${id} has an incomplete draft action.`);
                }
                return { slot, type, drafterId, character };
              });
              result.gameSequenceById.set(id, sequenceNumber);
              const telemetry = telemetryFor(result, sequenceNumber);
              telemetry.players = Array.isArray(game.players) ? game.players : [];
              telemetry.winnerTeamIds = new Set(
                (Array.isArray(game.teams) ? game.teams : [])
                  .filter((team: any) => team?.won === true)
                  .map((team: any) => String(team?.id ?? ''))
                  .filter(Boolean),
              );
              return { id, sequenceNumber, draftActions, players: telemetry.players };
            });
            result.finalSnapshot = {
              id: stateId,
              finished: state.finished === true,
              games,
            };
          }
        }
      }

      for (const game of event?.seriesStateDelta?.games ?? []) {
        const id = String(game?.id ?? '');
        const sequenceNumber = Number(game?.sequenceNumber);
        if (id && Number.isInteger(sequenceNumber) && sequenceNumber > 0) {
          result.gameSequenceById.set(id, sequenceNumber);
        }
      }
      captureTelemetry(event, envelope, result, startedAtBySequence);

      const record = extractDraftRecord(event, seriesId, feedPath, lineNumber, teamIds);
      if (!record) continue;
      result.actionRecords.push({ ...record, lineNumber });
    }
  };

  const decompressor = new Decompress((chunk) => {
    buffered += decoder.decode(chunk, { stream: true });
    let newline = buffered.indexOf('\n');
    while (newline >= 0) {
      const line = buffered.slice(0, newline).replace(/\r$/, '');
      buffered = buffered.slice(newline + 1);
      consumeLine(line);
      newline = buffered.indexOf('\n');
    }
  });

  try {
    for await (const chunk of createReadStream(feedPath)) {
      decompressor.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    }
    decompressor.push(new Uint8Array(0), true);
    buffered += decoder.decode();
    if (buffered.length) consumeLine(buffered.replace(/\r$/, ''));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`${seriesId} ${feedPath}`)) throw error;
    throw fail(error);
  }
  return result;
}

function sameAction(left: DraftAction, right: DraftAction): boolean {
  return left.slot === right.slot && left.type === right.type &&
    left.drafterId === right.drafterId && left.character === right.character;
}

function resolveSeriesActions(seriesId: string, games: GameMetadata[], feed: FeedResult): {
  actionsByGame: Map<string, DraftAction[]>;
  skipLog: Array<Record<string, unknown>>;
} {
  const fail = (reason: string): never => { throw new Error(`Series ${seriesId}: ${reason}`); };
  if (feed.sessionIds.size !== 1 || !feed.sessionIds.has(seriesId)) {
    fail(`single-session gate failed; observed series-state IDs: ${[...feed.sessionIds].join(', ') || '(none)'}.`);
  }
  const snapshot = feed.finalSnapshot;
  if (!snapshot || snapshot.id !== seriesId || !snapshot.finished) {
    fail('final includesFullState seriesState is missing, mismatched, or unfinished.');
  }
  if (snapshot.games.length !== games.length) {
    fail(`game-count gate failed; final state has ${snapshot.games.length}, metadata has ${games.length}.`);
  }

  const sequenceNumbers = snapshot.games.map((game) => game.sequenceNumber);
  if (new Set(sequenceNumbers).size !== sequenceNumbers.length ||
      sequenceNumbers.some((number, index) => !sequenceNumbers.includes(index + 1))) {
    fail(`unique-sequence gate failed; observed game sequence numbers: ${sequenceNumbers.join(', ')}.`);
  }

  const metadataById = new Map(games.map((game) => [game.id, game]));
  const metadataByNumber = new Map(games.map((game) => [game.number, game]));
  const snapshotBySequence = [...snapshot.games].sort((left, right) => left.sequenceNumber - right.sequenceNumber);
  const metadataBySnapshot = new Map<FullStateGame, GameMetadata>();
  const skipLog = [...feed.skipLog];
  const resolvedMetadata = new Set<string>();
  for (const stateGame of snapshotBySequence) {
    const metadata = metadataById.get(stateGame.id) ?? metadataByNumber.get(stateGame.sequenceNumber);
    if (!metadata || metadata.seriesId !== seriesId) {
      fail(`full-state game ${stateGame.id} sequence ${stateGame.sequenceNumber} cannot be joined to meta/games.csv.`);
    }
    if (resolvedMetadata.has(metadata.id)) fail(`multiple full-state games resolve to metadata game ${metadata.id}.`);
    resolvedMetadata.add(metadata.id);
    metadataBySnapshot.set(stateGame, metadata);
    if (metadata.id !== stateGame.id) {
      skipLog.push({
        seriesId,
        gameId: stateGame.id,
        gameNumber: stateGame.sequenceNumber,
        reasonCode: 'FULL_STATE_GAME_ID_NOT_IN_META',
        resolvedBy: 'UNIQUE_GAME_SEQUENCE_NUMBER',
      });
    }
  }
  if (resolvedMetadata.size !== games.length) fail('full-state metadata join did not cover every game.');

  const actionRecordsBySlot = new Map<string, CapturedAction[]>();
  const deltaIds = new Map<string, { gameNumber: number; count: number }>();
  for (const record of feed.actionRecords) {
    const stateGame = snapshotBySequence.find((game) => game.sequenceNumber === record.gameNumber);
    if (!stateGame) fail(`draft event line ${record.lineNumber} refers to unknown game sequence ${record.gameNumber}.`);
    const metadata = metadataBySnapshot.get(stateGame)!;
    if (metadata.sides[record.action.drafterId] !== record.side) {
      fail(`line ${record.lineNumber} actor side disagrees with metadata game ${metadata.id}.`);
    }
    const deltaInfo = deltaIds.get(record.deltaGameId) ?? { gameNumber: record.gameNumber, count: 0 };
    if (deltaInfo.gameNumber !== record.gameNumber) fail(`delta game ${record.deltaGameId} maps to multiple sequence numbers.`);
    deltaInfo.count += 1;
    deltaIds.set(record.deltaGameId, deltaInfo);
    const slotKey = `${record.gameNumber}:${record.action.slot}`;
    const records = actionRecordsBySlot.get(slotKey) ?? [];
    records.push(record);
    actionRecordsBySlot.set(slotKey, records);
  }

  for (const [deltaGameId, info] of deltaIds) {
    const metadata = metadataByNumber.get(info.gameNumber)!;
    if (metadataById.get(deltaGameId) !== metadata) {
      skipLog.push({
        seriesId,
        gameId: deltaGameId,
        gameNumber: info.gameNumber,
        draftEventCount: info.count,
        reasonCode: 'DELTA_GAME_ID_NOT_IN_META',
        resolvedBy: 'EVENT_STATE_SEQUENCE_VALIDATED_AGAINST_FINAL_FULL_STATE',
      });
    }
  }

  const actionsByGame = new Map<string, DraftAction[]>();
  for (const stateGame of snapshotBySequence) {
    const metadata = metadataBySnapshot.get(stateGame)!;
    const actions = [...stateGame.draftActions].sort((left, right) => left.slot - right.slot);
    for (let index = 0; index < actions.length; index += 1) {
      if (actions[index].slot !== index + 1 || !metadata.teams.includes(actions[index].drafterId)) {
        fail(`final-state game ${stateGame.id} has an invalid or gapped draft sequence at slot ${index + 1}.`);
      }
      const records = actionRecordsBySlot.get(`${stateGame.sequenceNumber}:${actions[index].slot}`) ?? [];
      const matching = records.filter((record) => sameAction(record.action, actions[index]));
      if (!matching.length) {
        skipLog.push(...records.map((record) => ({
          seriesId,
          gameId: record.deltaGameId,
          gameNumber: record.gameNumber,
          slot: record.action.slot,
          observed: record.action,
          authoritative: actions[index],
          lineNumber: record.lineNumber,
          reasonCode: 'DELTA_ACTION_SUPERSEDED_BY_FINAL_FULL_STATE',
        })));
        fail(`final-state action slot ${stateGame.sequenceNumber}:${actions[index].slot} has no matching draft event.`);
      }
      for (const record of records) {
        if (!sameAction(record.action, actions[index])) {
          skipLog.push({
            seriesId,
            gameId: record.deltaGameId,
            gameNumber: record.gameNumber,
            slot: record.action.slot,
            observed: record.action,
            authoritative: actions[index],
            lineNumber: record.lineNumber,
            reasonCode: 'DELTA_ACTION_SUPERSEDED_BY_FINAL_FULL_STATE',
          });
        }
      }
    }
    actionsByGame.set(metadata.id, actions);
  }
  return { actionsByGame, skipLog };
}

function assertRoleCoverage(profileActions: any[], championRoles: any): void {
  for (const type of ['pick', 'ban']) {
    for (const role of ROLE_NAMES) {
      const champions = new Set(
        profileActions
          .filter((action) => action.type === type && championRoles.champions[action.character]?.roles?.includes(role))
          .map((action) => action.character),
      );
      if (champions.size < 3) {
        throw new Error(`Profile has only ${champions.size} role-tagged ${type} champions for ${role}; expected at least three.`);
      }
    }
  }
}

async function buildFixture(): Promise<void> {
  const selectedIds: Set<string> = new Set([...PROFILE_SERIES.map(([id]) => id), SCENARIO_SERIES[0]]);
  const [seriesRows, gameRows, rosterRows, roleContents] = await Promise.all([
    loadCsv('lol/series.csv'),
    loadCsv('meta/games.csv'),
    loadCsv('meta/rosters.csv'),
    readFile(join(ROOT, 'c9-fearless-sandbox/src/champion-roles.json'), 'utf8'),
  ]);
  const roleFile = JSON.parse(roleContents);
  if (!roleFile?.champions || typeof roleFile.champions !== 'object') {
    throw new Error('c9-fearless-sandbox/src/champion-roles.json does not contain a champions map.');
  }
  const champions = Object.values(roleFile.champions) as any[];
  const withThreatTags = champions.filter((champion) => Array.isArray(champion?.threatTags) && champion.threatTags.length > 0).length;
  const withSoftCounters = champions.filter((champion) => Array.isArray(champion?.laneOpponentSoftCounters) && champion.laneOpponentSoftCounters.length > 0).length;
  if (withThreatTags < 50 || withSoftCounters < 40) {
    throw new Error('champion-roles.json lost required fields; refusing to overwrite.');
  }

  const seriesById = indexSeriesRows(seriesRows, selectedIds);
  validateSeriesSelection(seriesById);
  const gameMetadata = buildGameMetadata(gameRows, selectedIds);
  const rosterIndex = buildRosterIndex(rosterRows, selectedIds);
  const actionsByGame = new Map<string, DraftAction[]>();
  const feedsBySeries = new Map<string, FeedResult>();
  const skipLog: Array<Record<string, unknown>> = [];
  const allSeriesIds = [...PROFILE_SERIES.map(([id]) => id), SCENARIO_SERIES[0]];

  for (const seriesId of allSeriesIds) {
    const metadataGames = gameMetadata.bySeries.get(seriesId)!;
    const teamIds = new Set(metadataGames[0].teams);
    const feed = await streamDraftFeed(seriesId, teamIds, metadataGames);
    const resolved = resolveSeriesActions(seriesId, metadataGames, feed);
    feedsBySeries.set(seriesId, feed);
    for (const [gameId, actions] of resolved.actionsByGame) actionsByGame.set(gameId, actions);
    skipLog.push(...resolved.skipLog);
  }

  const skipCounts = new Map<string, number>();
  for (const item of skipLog) {
    const reasonCode = String(item.reasonCode ?? 'UNCLASSIFIED');
    skipCounts.set(reasonCode, (skipCounts.get(reasonCode) ?? 0) + 1);
    console.log(`[SKIP ${reasonCode}] ${JSON.stringify(item)}`);
  }
  console.log('Skip summary:', JSON.stringify({
    loggedSkips: skipLog.length,
    skippedDraftActions: skipCounts.get('DELTA_ACTION_SUPERSEDED_BY_FINAL_FULL_STATE') ?? 0,
    byReasonCode: Object.fromEntries([...skipCounts.entries()].sort(([left], [right]) => left.localeCompare(right))),
  }, null, 2));

  const profileDraftActions: any[] = [];
  const profileGames: any[] = [];
  for (const [seriesId] of PROFILE_SERIES) {
    for (const game of gameMetadata.bySeries.get(seriesId)!) {
      const actions = actionsByGame.get(game.id)!;
      const feed = feedsBySeries.get(seriesId)!;
      const enriched = gameEnrichment(game, actions, feed, rosterIndex, roleFile.champions);
      profileGames.push({
        seriesId,
        gameId: game.id,
        gameNumber: game.number,
        teams: game.teams,
        sides: game.sides,
        winnerTeamId: game.winnerTeamId,
        patch: game.patch,
        ...enriched,
      });
      for (const action of actions) {
        if (action.drafterId !== PROFILE_TEAM_ID) continue;
        const champion = roleFile.champions[action.character];
        profileDraftActions.push({
          seriesId,
          gameNumber: game.number,
          slot: action.slot,
          side: game.sides[PROFILE_TEAM_ID],
          type: action.type,
          character: action.character,
          roles: champion?.roles ?? [],
          archetypes: champion?.archetypes ?? [],
        });
      }
    }
  }
  assertRoleCoverage(profileDraftActions, roleFile);

  const scenarioId = SCENARIO_SERIES[0];
  const scenarioGames = gameMetadata.bySeries.get(scenarioId)!;
  const scenarioTeams = [...scenarioGames[0].teams];
  const fixture = {
    profile: {
      teamId: PROFILE_TEAM_ID,
      teamName: PROFILE_TEAM_NAME,
      seriesIds: PROFILE_SERIES.map(([id]) => id),
      draftActions: profileDraftActions,
      games: profileGames,
    },
    scenario: {
      seriesId: scenarioId,
      teams: scenarioTeams,
      games: scenarioGames.map((game) => ({
        number: game.number,
        id: game.id,
        actions: actionsByGame.get(game.id)!.map((action) => ({
          slot: action.slot,
          type: action.type,
          drafterId: action.drafterId,
          character: action.character,
          side: game.sides[action.drafterId],
        })),
      })),
    },
    metadata: {
      builtAt: new Date().toISOString(),
      profileSeriesCount: PROFILE_SERIES.length,
      scenarioExcluded: true,
    },
  };
  if (fixture.profile.seriesIds.some((seriesId: string) => seriesId === fixture.scenario.seriesId)) {
    throw new Error('Held-out scenario series leaked into profile.seriesIds.');
  }

  if (process.argv.includes('--report-only')) {
    console.log('Report-only mode: no fixture files written.');
    return;
  }

  const contents = `${JSON.stringify(fixture)}\n`;
  if (Buffer.byteLength(contents, 'utf8') >= 500 * 1024) {
    throw new Error(`Derived fixture is ${Buffer.byteLength(contents, 'utf8')} bytes; maximum is below 500 KB.`);
  }
  const canonicalPath = join(ROOT, 'data/fixture-multi.json');
  const runtimePath = join(ROOT, 'c9-fearless-sandbox/src/fixture-multi.json');
  const runtimeRolePath = join(ROOT, 'c9-fearless-sandbox/src/champion-roles.json');
  await Promise.all([
    mkdir(dirname(canonicalPath), { recursive: true }),
    mkdir(dirname(runtimePath), { recursive: true }),
  ]);
  await Promise.all([
    writeFile(canonicalPath, contents),
    writeFile(runtimePath, contents),
    writeFile(runtimeRolePath, roleContents),
  ]);
  console.log(`Wrote ${canonicalPath} (${Buffer.byteLength(contents, 'utf8')} bytes).`);
  console.log(`Wrote runtime assets ${runtimePath} and ${runtimeRolePath}.`);
}

export {
  extractDraftRecord,
  parseCsv,
  streamDraftFeed,
  validateSeriesSelection,
  PROFILE_SERIES,
  SCENARIO_SERIES,
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  buildFixture().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}