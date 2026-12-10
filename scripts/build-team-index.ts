import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decompress } from 'fzstd';
import { buildTeamIndex, canonicalTeamName, parseCsv } from '../src/teamIndex.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GRID = process.env.STL_DATA_DIR ?? join(homedir(), 'saturumah/grid-starter');
const OUTPUT = join(ROOT, 'src', 'team-index.json');

type CsvRow = Record<string, string>;
type TeamMetadata = { id: string; name: string; side: string };
type GameMetadata = {
  id: string;
  seriesId: string;
  number: number;
  startedAt: string;
  winnerTeamId: string;
  teams: TeamMetadata[];
  draftActions: Map<number, { teamId: string; type: string; champion: string }>;
  players: { playerId: string; teamId: string; name: string; champion: string; participationStatus: string }[];
  firstObjectivesByTeam: Record<string, { firstVoidgrubSeconds?: number; firstDragonSeconds?: number }>;
};

function isTrue(value: string | undefined): boolean {
  return String(value ?? '').toLocaleLowerCase('en-US') === 'true';
}

function validGame(row: CsvRow, seriesById: Map<string, CsvRow>): boolean {
  const teamIds = [String(row.team1_id ?? ''), String(row.team2_id ?? '')];
  return String(row.title ?? '').toLocaleLowerCase('en-US') === 'lol' &&
    isTrue(row.finished) && isTrue(row.session_valid) &&
    teamIds.every(Boolean) && teamIds[0] !== teamIds[1] &&
    teamIds.includes(String(row.winner_team_id ?? '')) &&
    Boolean(seriesById.get(String(row.series_id ?? '')));
}

function buildGame(row: CsvRow): GameMetadata {
  const number = Number(row.game_number);
  const teams = [1, 2].map((index) => ({
    id: String(row[`team${index}_id`] ?? ''),
    name: String(row[`team${index}_name`] ?? '').trim(),
    side: String(row[`team${index}_side`] ?? '').toLocaleLowerCase('en-US'),
  }));
  if (!String(row.game_id ?? '') || !Number.isInteger(number) || number < 1 ||
      teams.some((team) => !team.id || !team.name || !['blue', 'red'].includes(team.side)) ||
      teams[0].side === teams[1].side) {
    throw new Error(`meta/games.csv has an incomplete eligible game row in series ${row.series_id ?? '(unknown)'}.`);
  }
  return {
    id: String(row.game_id),
    seriesId: String(row.series_id),
    number,
    startedAt: String(row.started_at ?? ''),
    winnerTeamId: String(row.winner_team_id ?? ''),
    teams,
    draftActions: new Map(),
    players: [],
    firstObjectivesByTeam: Object.fromEntries(teams.map((team) => [team.id, {}])),
  };
}

function clockSeconds(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const parts = value.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!parts) return null;
  return parts[3] === undefined
    ? Number(parts[1]) * 60 + Number(parts[2])
    : Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

function stateOf(value: any): any {
  return value?.state && typeof value.state === 'object' ? value.state : {};
}

function resolveGame(record: any, byId: Map<string, GameMetadata>, byNumber: Map<number, GameMetadata>): GameMetadata | null {
  const id = String(record?.id ?? '');
  if (id && byId.has(id)) return byId.get(id)!;
  const number = Number(record?.sequenceNumber);
  return Number.isInteger(number) ? byNumber.get(number) ?? null : null;
}

function applyDraftActions(game: GameMetadata, actions: any[], replace = false): void {
  if (replace) game.draftActions.clear();
  const teamIds = new Set(game.teams.map((team) => team.id));
  for (const action of actions) {
    const slot = Number(action?.sequenceNumber);
    const type = String(action?.type ?? '').toLocaleLowerCase('en-US');
    const teamId = String(action?.drafter?.id ?? '');
    const champion = String(action?.draftable?.name ?? '').trim();
    if (!Number.isInteger(slot) || slot < 1 || !['pick', 'ban'].includes(type) || !teamIds.has(teamId) || !champion) continue;
    game.draftActions.set(slot, { teamId, type, champion });
  }
}

function objectiveTime(event: any, envelope: any, game: GameMetadata): number | null {
  const actor = stateOf(event?.actor);
  const target = stateOf(event?.target);
  const actorGame = actor.game ?? {};
  const targetGame = target.game ?? {};
  const clock = clockSeconds(actorGame.clock ?? targetGame.clock ?? event?.clock);
  if (clock !== null) return clock;
  const startedAt = Date.parse(game.startedAt);
  const occurredAt = Date.parse(String(envelope?.occurredAt ?? ''));
  return Number.isFinite(startedAt) && Number.isFinite(occurredAt) && occurredAt >= startedAt
    ? Math.round((occurredAt - startedAt) / 1000)
    : null;
}

function recordObjective(event: any, envelope: any, game: GameMetadata): void {
  const type = String(event?.type ?? '');
  if (!/^player-completed-slay/i.test(type)) return;
  const actor = stateOf(event?.actor);
  const target = stateOf(event?.target);
  const objectiveName = `${type} ${target.name ?? target.objective?.name ?? ''}`;
  const metric = /void[\s_-]*grub/i.test(objectiveName)
    ? 'firstVoidgrubSeconds'
    : /dragon/i.test(objectiveName) ? 'firstDragonSeconds' : null;
  if (!metric) return;
  const seconds = objectiveTime(event, envelope, game);
  if (seconds === null) return;

  const actorTeamId = String(actor.teamId ?? actor.team?.id ?? '');
  const actorSide = String(actor.side ?? '').toLocaleLowerCase('en-US');
  const team = game.teams.find((candidate) => candidate.id === actorTeamId || candidate.side === actorSide);
  if (!team) return;
  const prior = game.firstObjectivesByTeam[team.id][metric];
  if (prior === undefined || seconds < prior) game.firstObjectivesByTeam[team.id][metric] = seconds;
}

async function consumeSeriesFeed(seriesId: string, feedPath: string, games: GameMetadata[]): Promise<void> {
  const byId = new Map(games.map((game) => [game.id, game]));
  const byNumber = new Map(games.map((game) => [game.number, game]));
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffered = '';
  let lineNumber = 0;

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
      if (event?.includesFullState === true && Array.isArray(event?.seriesState?.games)) {
        for (const stateGame of event.seriesState.games) {
          const game = resolveGame(stateGame, byId, byNumber);
          if (game && Array.isArray(stateGame?.draftActions)) applyDraftActions(game, stateGame.draftActions, true);
        }
      }

      for (const deltaGame of event?.seriesStateDelta?.games ?? []) {
        const game = resolveGame(deltaGame, byId, byNumber);
        if (game && Array.isArray(deltaGame?.draftActions)) applyDraftActions(game, deltaGame.draftActions);
      }

      const actorGame = stateOf(event?.actor).game;
      const targetGame = stateOf(event?.target).game;
      const deltaGames = event?.seriesStateDelta?.games ?? [];
      const game = resolveGame(actorGame, byId, byNumber) ??
        resolveGame(targetGame, byId, byNumber) ??
        (deltaGames.length === 1 ? resolveGame(deltaGames[0], byId, byNumber) : null);
      if (game) recordObjective(event, envelope, game);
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
    throw new Error(`${feedPath}${lineNumber ? ` line ${lineNumber}` : ''}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function main(): Promise<void> {
  const gamesPath = join(GRID, 'meta', 'games.csv');
  const seriesPath = join(GRID, 'lol', 'series.csv');
  const rolesPath = join(ROOT, 'src', 'champion-roles.json');
  if (!existsSync(gamesPath) || !existsSync(seriesPath)) {
    throw new Error(`Local GRID metadata is unavailable under ${GRID}; set STL_DATA_DIR to the GRID starter directory.`);
  }

  const [gameRows, seriesRows, rosterRows, roleContents] = await Promise.all([
    readFile(gamesPath, 'utf8').then(parseCsv),
    readFile(seriesPath, 'utf8').then(parseCsv),
    readFile(join(GRID, 'meta', 'rosters.csv'), 'utf8').then(parseCsv),
    readFile(rolesPath, 'utf8'),
  ]);
  const seriesById = new Map(seriesRows.map((row) => [String(row.series_id ?? ''), row]));
  const eligibleRows = gameRows.filter((row) => validGame(row, seriesById));
  const selectedSeries = new Set(eligibleRows
    .filter((row) => [row.team1_name, row.team2_name].some((name) => canonicalTeamName(name)))
    .map((row) => String(row.series_id)));
  const selectedRows = eligibleRows.filter((row) => selectedSeries.has(String(row.series_id)));
  const feedPaths = new Map([...selectedSeries].map((seriesId) => [
    seriesId,
    join(GRID, 'lol', `events_${seriesId}_grid.jsonl.zst`),
  ]));
  const seriesWithFeeds = new Set([...feedPaths].filter(([, path]) => existsSync(path)).map(([seriesId]) => seriesId));
  const metadataGames = selectedRows
    .filter((row) => seriesWithFeeds.has(String(row.series_id)))
    .map(buildGame);
  const selectedGameIds = new Set(metadataGames.map((game) => game.id));
  const playersByGame = new Map<string, GameMetadata['players']>();
  for (const row of rosterRows) {
    const gameId = String(row.game_id ?? '');
    const teamId = String(row.team_id ?? '');
    const playerId = String(row.player_id ?? '');
    const name = String(row.player_name ?? '').trim();
    const champion = String(row.character_name ?? '').trim();
    const participationStatus = String(row.participation_status ?? '').toLocaleLowerCase('en-US');
    if (String(row.title ?? '').toLocaleLowerCase('en-US') !== 'lol'
      || !selectedGameIds.has(gameId) || !playerId || !name || !champion || participationStatus !== 'active') continue;
    const players = playersByGame.get(gameId) ?? [];
    players.push({ playerId, teamId, name, champion, participationStatus });
    playersByGame.set(gameId, players);
  }
  for (const game of metadataGames) game.players = playersByGame.get(game.id) ?? [];
  const gamesBySeries = new Map<string, GameMetadata[]>();
  for (const game of metadataGames) {
    const group = gamesBySeries.get(game.seriesId) ?? [];
    group.push(game);
    gamesBySeries.set(game.seriesId, group);
  }

  for (const [seriesId, games] of gamesBySeries) {
    await consumeSeriesFeed(seriesId, feedPaths.get(seriesId)!, games);
  }

  const aggregateGames = metadataGames.map((game) => ({
    seriesId: game.seriesId,
    gameNumber: game.number,
    eligible: true,
    winnerTeamId: game.winnerTeamId,
    teams: game.teams,
    draftActions: [...game.draftActions.values()],
    players: game.players,
    firstObjectivesByTeam: game.firstObjectivesByTeam,
  }));
  const index = buildTeamIndex(aggregateGames, JSON.parse(roleContents));
  const serialized = `${JSON.stringify(index, null, 2)}\n`;
  const size = Buffer.byteLength(serialized);
  if (size >= 100 * 1024) throw new Error(`Aggregate index is ${size} bytes; it must remain under 100 KB.`);
  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, serialized);
  console.log(`Wrote ${OUTPUT} (${size} bytes) from ${metadataGames.length} eligible games in ${gamesBySeries.size} series feeds.`);
  for (const team of index.teams) {
    console.log(`${team.name}: ${team.totalSeriesPlayed} series, ${team.eligibleGames} eligible games.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});