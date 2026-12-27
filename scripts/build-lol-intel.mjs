import { promises as fs } from "node:fs";
import path from "node:path";
import { decompress } from "fzstd";
import {
  EXTRACTOR_VERSION,
  INTEL_SCHEMA_VERSION,
  buildLolIntel,
  extractSeriesFacts,
  parseCsv,
} from "../src/lolIntel.mjs";

const PROJECT_DIR = path.resolve(import.meta.dirname, "..");
const GRID_DIR = process.env.STL_DATA_DIR || path.join(process.env.HOME, "saturumah/grid-starter");
const META_DIR = path.join(GRID_DIR, "meta");
const LOL_DIR = path.join(GRID_DIR, "lol");
const OUTPUT_FILE = path.join(PROJECT_DIR, "public/lol-intel.json");
const CACHE_DIR = path.join(PROJECT_DIR, "artifacts/lol-intel-cache");

const REQUIRED = {
  "teams.csv": ["title", "team_id", "name", "other_names"],
  "players.csv": ["title", "player_id", "name", "other_names"],
  "games.csv": [
    "title", "series_id", "game_id", "game_number", "patch", "started_at", "finished",
    "winner_team_id", "team1_id", "team1_name", "team1_side", "team2_id", "team2_name", "team2_side", "session_valid",
  ],
  "rosters.csv": [
    "title", "series_id", "game_id", "game_number", "team_id", "side", "player_id",
    "player_name", "character_name", "participation_status",
  ],
  "series.csv": ["series_id", "event"],
};

async function readCsv(dir, file) {
  const text = await fs.readFile(path.join(dir, file), "utf8");
  const parsed = parseCsv(text);
  if (parsed.records.length === 0) throw new Error(`${file} has no data rows`);
  const missing = REQUIRED[file].filter((column) => !(column in parsed.records[0]));
  if (missing.length > 0) throw new Error(`${file} missing required column(s): ${missing.join(", ")}`);
  return parsed;
}

async function listFeedFiles() {
  const entries = await fs.readdir(LOL_DIR, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const full = path.join(LOL_DIR, entry.name);
    if (entry.isFile() && entry.name.endsWith(".jsonl.zst")) {
      out.push({ file: full, compressed: true });
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      out.push({ file: full, compressed: false });
    } else if (entry.isDirectory() && entry.name.endsWith(".jsonl")) {
      for (const inner of await fs.readdir(full, { withFileTypes: true })) {
        if (inner.isFile() && /\.jsonl?$/.test(inner.name)) {
          out.push({ file: path.join(full, inner.name), compressed: false });
        }
      }
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

function parseEnvelopes(text, label, parse) {
  const envelopes = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].trim()) continue;
    try {
      envelopes.push(JSON.parse(lines[index]));
    } catch {
      parse.jsonParseErrors += 1;
      if (parse.samples.length < 5) parse.samples.push(`${label}:${index + 1}`);
    }
  }
  return envelopes;
}

async function loadFacts(item, rel, telemetry) {
  const stat = await fs.stat(item.file);
  const cacheFile = path.join(CACHE_DIR, `${rel.replace(/[\\/]/g, "__")}.json`);
  try {
    const cached = JSON.parse(await fs.readFile(cacheFile, "utf8"));
    if (cached.size === stat.size && cached.mtimeMs === stat.mtimeMs && cached.extractorVersion === EXTRACTOR_VERSION) {
      telemetry.cache.hits += 1;
      return cached;
    }
  } catch {
    // no usable cache entry; decode below
  }

  telemetry.cache.misses += 1;
  const buf = await fs.readFile(item.file);
  let text;
  try {
    text = item.compressed
      ? new TextDecoder().decode(decompress(new Uint8Array(buf)))
      : buf.toString("utf8");
  } catch (err) {
    telemetry.decodeErrors.push({ file: rel, message: String(err?.message ?? err) });
    return null;
  }

  const parse = { jsonParseErrors: 0, samples: [] };
  const envelopes = parseEnvelopes(text, rel, parse);
  const facts = extractSeriesFacts(envelopes);
  const record = {
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    extractorVersion: EXTRACTOR_VERSION,
    parse,
    facts,
  };
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(cacheFile, JSON.stringify(record));
  return record;
}

async function main() {
  const started = Date.now();
  const telemetry = {
    gridDir: "grid-starter",
    sources: { zstFiles: 0, plainFiles: 0, decodeErrors: 0 },
    decodeErrors: [],
    jsonParseErrors: 0,
    jsonErrorSamples: [],
    cache: { hits: 0, misses: 0 },
    feeds: { loaded: 0, duplicateGameIds: 0, seriesWithoutCsvRow: 0, emptySeries: 0 },
    eventStats: { envelopes: 0, duplicateEnvelopes: 0, events: 0, duplicateEvents: 0, unassignedEvents: 0, malformedEvents: 0 },
    eventTypeCounts: {},
    csv: {},
  };

  const csvFiles = {
    "teams.csv": META_DIR,
    "players.csv": META_DIR,
    "games.csv": META_DIR,
    "rosters.csv": META_DIR,
    "series.csv": LOL_DIR,
  };
  const csv = {};
  for (const [file, dir] of Object.entries(csvFiles)) {
    const parsed = await readCsv(dir, file);
    csv[file] = parsed.records;
    telemetry.csv[file] = { rows: parsed.records.length, malformedRows: parsed.malformedRows };
  }

  const seriesEvent = new Map(csv["series.csv"].map((row) => [row.series_id, row.event]));
  const seenGameIds = new Set();
  const feeds = [];
  for (const item of await listFeedFiles()) {
    const rel = path.relative(GRID_DIR, item.file);
    if (item.compressed) telemetry.sources.zstFiles += 1;
    else telemetry.sources.plainFiles += 1;

    const record = await loadFacts(item, rel, telemetry);
    if (!record) {
      telemetry.sources.decodeErrors += 1;
      continue;
    }
    telemetry.jsonParseErrors += record.parse.jsonParseErrors;
    telemetry.jsonErrorSamples.push(...record.parse.samples);
    const { facts } = record;
    if (!facts.seriesId) {
      telemetry.feeds.emptySeries += 1;
      continue;
    }
    if (!seriesEvent.has(facts.seriesId)) telemetry.feeds.seriesWithoutCsvRow += 1;

    const games = facts.games.filter((game) => {
      if (seenGameIds.has(game.gameId)) {
        telemetry.feeds.duplicateGameIds += 1;
        return false;
      }
      seenGameIds.add(game.gameId);
      return true;
    });
    for (const [key, value] of Object.entries(facts.stats)) {
      if (key in telemetry.eventStats && typeof value === "number") telemetry.eventStats[key] += value;
    }
    for (const [type, count] of Object.entries(facts.stats.typeCounts)) {
      telemetry.eventTypeCounts[type] = (telemetry.eventTypeCounts[type] || 0) + count;
    }
    feeds.push({ file: rel, seriesId: facts.seriesId, games });
    telemetry.feeds.loaded += 1;
  }
  telemetry.jsonErrorSamples = telemetry.jsonErrorSamples.slice(0, 10);

  const intel = buildLolIntel({
    teamRows: csv["teams.csv"],
    playerRows: csv["players.csv"],
    gameRows: csv["games.csv"],
    rosterRows: csv["rosters.csv"],
    seriesRows: csv["series.csv"],
    feeds,
    telemetry: { ...telemetry, durationSeconds: Math.round((Date.now() - started) / 1000) },
  });
  intel.schemaVersion = INTEL_SCHEMA_VERSION;

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(intel));
  console.log(`Wrote ${path.relative(PROJECT_DIR, OUTPUT_FILE)}`);
  console.log(`  feeds loaded: ${telemetry.feeds.loaded}, decode errors: ${telemetry.sources.decodeErrors}, json parse errors: ${telemetry.jsonParseErrors}`);
  console.log(`  cache hits: ${telemetry.cache.hits}, misses: ${telemetry.cache.misses}`);
  console.log(`  teams: ${intel.teams.length}, players: ${intel.players.length}, champions: ${intel.champions.length}`);
  console.log(`  valid finished session games: ${intel.telemetry.games.validFinishedSessionValid}, feeds matched: ${intel.telemetry.games.feedGamesMatchedToGamesCsv}`);
}

main().catch((err) => {
  console.error("build-lol-intel failed:", err);
  process.exit(1);
});
