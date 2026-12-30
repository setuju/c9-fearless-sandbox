import { decodeGridFile } from "./history-upload.mjs";

const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];

function isZstd(bytes) {
  return bytes.byteLength >= ZSTD_MAGIC.length && ZSTD_MAGIC.every((byte, index) => bytes[index] === byte);
}

function compareText(left, right) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

function gameReferenceOf(events) {
  for (const event of events) {
    for (const entity of [event?.actor, event?.target]) {
      if (entity?.type === "game" && entity.state?.id !== undefined && entity.state?.id !== null) return entity.state;
    }
  }
  for (const event of events) {
    for (const game of [...(event?.seriesState?.games ?? []), ...(event?.seriesStateDelta?.games ?? [])]) {
      if (game?.id !== undefined && game?.id !== null) return game;
    }
  }
  return null;
}

function envelopeProblem(envelope) {
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return "line is not a JSON object";
  if (envelope.seriesId === undefined || envelope.seriesId === null || String(envelope.seriesId) === "") return "missing seriesId";
  if (typeof envelope.sequenceNumber !== "number" || !Number.isFinite(envelope.sequenceNumber)) return "missing or non-numeric sequenceNumber";
  if (!Number.isFinite(Date.parse(String(envelope.occurredAt ?? "")))) return "missing or invalid occurredAt";
  if (!Array.isArray(envelope.events)) return "events is not an array";
  return null;
}

function toRecord(envelope, source, lineNumber) {
  const game = gameReferenceOf(envelope.events);
  return {
    source,
    lineNumber,
    seriesId: String(envelope.seriesId),
    sequenceNumber: envelope.sequenceNumber,
    occurredAt: String(envelope.occurredAt),
    occurredMs: Date.parse(String(envelope.occurredAt)),
    gameId: game ? String(game.id) : null,
    gameNumber: typeof game?.sequenceNumber === "number" ? game.sequenceNumber : null,
    events: envelope.events,
  };
}

export async function decodeInputFile(fileName, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const format = isZstd(data) ? "zstd" : "jsonl";
  try {
    const text = await decodeGridFile(format === "zstd" ? "input.zst" : "input.jsonl", data);
    return { ok: true, format, text, diagnostics: [] };
  } catch (error) {
    return { ok: false, format, text: "", diagnostics: [{ source: fileName, reason: error.message }] };
  }
}

export function parseRecords(text, source = "input") {
  const records = [];
  const skipped = [];
  String(text ?? "").split(/\r?\n/).forEach((line, index) => {
    const lineNumber = index + 1;
    if (!line.trim()) return;
    let envelope;
    try {
      envelope = JSON.parse(line);
    } catch {
      skipped.push({ source, lineNumber, reason: "malformed JSON" });
      return;
    }
    const reason = envelopeProblem(envelope);
    if (reason) skipped.push({ source, lineNumber, reason });
    else records.push(toRecord(envelope, source, lineNumber));
  });
  return { records, skipped };
}

export async function ingestInputFiles(inputs) {
  const files = [];
  const records = [];
  const skipped = [];
  for (const { fileName, bytes } of inputs) {
    const decoded = await decodeInputFile(fileName, bytes);
    if (!decoded.ok) {
      files.push({ fileName, format: decoded.format, ok: false, recordCount: 0, skippedCount: 0, error: decoded.diagnostics[0].reason });
      continue;
    }
    const parsed = parseRecords(decoded.text, fileName);
    records.push(...parsed.records);
    skipped.push(...parsed.skipped);
    files.push({ fileName, format: decoded.format, ok: true, recordCount: parsed.records.length, skippedCount: parsed.skipped.length, error: null });
  }
  return { records, skipped, files };
}

export function filterByIds(records, { matchId, gameId } = {}) {
  const series = String(matchId ?? "").trim();
  const game = String(gameId ?? "").trim();
  return records.filter((record) => record.seriesId === series && (!game || record.gameId === game));
}

function compareRecords(left, right) {
  return compareText(left.gameId ?? "", right.gameId ?? "")
    || left.sequenceNumber - right.sequenceNumber
    || left.occurredMs - right.occurredMs
    || compareText(left.source, right.source)
    || left.lineNumber - right.lineNumber;
}

export function dedupeAndSort(records) {
  const sorted = [...records].sort(compareRecords);
  const unique = [];
  let previousKey = null;
  for (const record of sorted) {
    const key = `${record.gameId ?? ""}|${record.sequenceNumber}|${record.occurredAt}`;
    if (key === previousKey) continue;
    previousKey = key;
    unique.push(record);
  }
  return unique;
}

export const DEFAULT_EPS = 150;
export const DEFAULT_MIN_DWELL = 3;
export const SPARSE_SEQUENCE_LIMIT = 23;
export const DEFAULT_ISOLATED_DEATH_DISTANCE = 4000;
export const DEFAULT_UNSPENT_GOLD = 1000;
export const CHECKPOINT_FRACTIONS = [0.25, 0.5, 0.75, 1];
export const MAP_SIZE = 15000;

const SIDES = ["blue", "red"];
const STRUCTURE_TARGET_TYPES = new Set(["tower", "inhibitor", "nexus"]);
const SECTOR_ROWS = ["south", "central", "north"];
const SECTOR_COLUMNS = ["west", "central", "east"];

const PLAYER_NUMBER_KEYS = ["money", "loadoutValue", "netWorth", "totalMoneyEarned", "currentHealth", "level"];

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function booleanState(value) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

function roundTo(value, digits) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function toPosition(value) {
  if (!value || typeof value !== "object") return null;
  const x = finiteNumber(value.x);
  const y = finiteNumber(value.y);
  return x === null || y === null ? null : { x, y };
}

function playerIdOf(entity) {
  const id = entity.state?.id ?? entity.id;
  return id === undefined || id === null || String(id) === "" ? null : String(id);
}

function playerGameStateOf(entity) {
  const state = entity.state && typeof entity.state === "object" ? entity.state : {};
  return state.game && typeof state.game === "object" ? state.game : state;
}

function createPlayer(id) {
  return {
    id,
    name: null,
    champion: null,
    side: null,
    position: null,
    positionObserved: false,
    money: null,
    loadoutValue: null,
    netWorth: null,
    totalMoneyEarned: null,
    currentHealth: null,
    alive: null,
    level: null,
    inventory: [],
  };
}

function applyPlayerEntity(roster, entity) {
  const id = playerIdOf(entity);
  if (!id) return;
  const state = entity.state && typeof entity.state === "object" ? entity.state : {};
  const game = playerGameStateOf(entity);
  const player = roster.get(id) ?? createPlayer(id);
  const name = String(state.name ?? entity.name ?? "");
  if (name) player.name = name;
  const champion = String(game.champion ?? game.character ?? game.characterName ?? game.championName
    ?? state.champion ?? state.character ?? state.characterName ?? state.championName
    ?? entity.champion ?? entity.character ?? entity.characterName ?? entity.championName ?? "");
  if (champion) player.champion = champion;
  const side = String(state.side ?? entity.side ?? "").toLocaleLowerCase("en-US");
  if (side) player.side = side;
  const position = toPosition(game.position);
  if (position) {
    player.position = position;
    player.positionObserved = true;
  }
  for (const key of PLAYER_NUMBER_KEYS) {
    const value = finiteNumber(game[key]);
    if (value !== null) player[key] = value;
  }
  const alive = booleanState(game.alive);
  if (alive !== null) player.alive = alive;
  if (Array.isArray(game.inventory?.items)) {
    player.inventory = game.inventory.items
      .filter((item) => item?.id !== undefined && item?.id !== null)
      .map((item) => ({ id: String(item.id), name: String(item.name ?? "") }));
  }
  roster.set(id, player);
}

function sideOfEntity(entity) {
  return String(entity?.state?.side ?? entity?.side ?? "").toLocaleLowerCase("en-US") || null;
}

function structureOwnerSide(structureId) {
  const prefix = String(structureId ?? "").split("-")[0];
  return SIDES.includes(prefix) ? prefix : null;
}

function notableEvents(events) {
  const notable = [];
  for (const event of events ?? []) {
    const type = String(event?.type ?? "");
    const target = event?.target;
    if (/picked-character|banned-character/.test(type)) {
      notable.push({
        kind: /banned-character/.test(type) ? "ban" : "pick",
        side: sideOfEntity(event.actor),
        name: String(target?.state?.name ?? target?.name ?? ""),
      });
    } else if (/killed-player/.test(type) && target?.type === "player") {
      notable.push({ kind: "kill", side: sideOfEntity(event.actor), victimId: String(target.id ?? "") });
    } else if (/destroyed/.test(type) && STRUCTURE_TARGET_TYPES.has(target?.type)) {
      notable.push({
        kind: "structure",
        side: sideOfEntity(event.actor),
        structure: String(target.id ?? ""),
        lostSide: structureOwnerSide(target.id),
      });
    }
  }
  return notable;
}

export function buildFrames(records) {
  const roster = new Map();
  const frames = [];
  let currentGameId;
  for (const record of records) {
    if (record.gameId !== currentGameId) {
      roster.clear();
      currentGameId = record.gameId;
    }
    for (const player of roster.values()) player.positionObserved = false;
    for (const event of record.events ?? []) {
      for (const entity of [event?.actor, event?.target]) {
        if (entity?.type === "player") applyPlayerEntity(roster, entity);
      }
    }
    const players = [...roster.values()]
      .sort((left, right) => compareText(left.id, right.id))
      .map((player) => ({
        ...player,
        position: player.position ? { ...player.position } : null,
        inventory: player.inventory.map((item) => ({ ...item })),
      }));
    frames.push({
      index: frames.length,
      sequenceNumber: record.sequenceNumber,
      occurredAt: record.occurredAt,
      gameId: record.gameId,
      players,
      events: notableEvents(record.events),
    });
  }
  return frames;
}

export function buildCompositeTracks(frames, eps = DEFAULT_EPS, minDwell = DEFAULT_MIN_DWELL) {
  const samplesByPlayer = new Map();
  for (const frame of frames) {
    for (const player of frame.players) {
      if (!player.positionObserved || !player.position || player.alive === null) continue;
      const key = `${frame.gameId ?? ""}|${player.id}`;
      const samples = samplesByPlayer.get(key) ?? [];
      samples.push({ gameId: frame.gameId, playerId: player.id, side: player.side, sequenceNumber: frame.sequenceNumber, x: player.position.x, y: player.position.y, alive: player.alive });
      samplesByPlayer.set(key, samples);
    }
  }
  const nodes = [];
  const polylines = [];
  for (const samples of samplesByPlayer.values()) {
    const clusters = [];
    let current = null;
    for (const sample of samples) {
      const sameCluster = current
        && current.alive === sample.alive
        && Math.hypot(sample.x - current.last.x, sample.y - current.last.y) <= eps;
      if (sameCluster) {
        current.members.push(sample);
        current.last = sample;
        continue;
      }
      if (current) clusters.push(current);
      current = { alive: sample.alive, last: sample, members: [sample] };
    }
    if (current) clusters.push(current);
    const playerNodes = clusters.map((cluster) => {
      const count = cluster.members.length;
      const first = cluster.members[0];
      const x = cluster.members.reduce((sum, member) => sum + member.x, 0) / count;
      const y = cluster.members.reduce((sum, member) => sum + member.y, 0) / count;
      return {
        gameId: first.gameId,
        playerId: first.playerId,
        side: first.side,
        x: roundTo(x, 2),
        y: roundTo(y, 2),
        startSeq: first.sequenceNumber,
        endSeq: cluster.last.sequenceNumber,
        count,
        alive: first.alive,
        dwell: count >= minDwell,
      };
    });
    nodes.push(...playerNodes);
    if (playerNodes.length > 0) {
      polylines.push({
        gameId: playerNodes[0].gameId,
        playerId: playerNodes[0].playerId,
        side: playerNodes[0].side,
        points: playerNodes.map((node) => ({ x: node.x, y: node.y })),
      });
    }
  }
  return { nodes, polylines };
}

export function coverageReport(frames) {
  const sequenceGaps = [];
  let playerSamples = 0;
  let observedSamples = 0;
  let framesWithoutCoords = 0;
  let earlyFrames = 0;
  let earlyWithoutCoords = 0;
  frames.forEach((frame, index) => {
    const previous = frames[index - 1];
    if (previous && previous.gameId === frame.gameId && frame.sequenceNumber - previous.sequenceNumber > 1) {
      sequenceGaps.push({
        gameId: frame.gameId,
        afterSequence: previous.sequenceNumber,
        beforeSequence: frame.sequenceNumber,
        missing: frame.sequenceNumber - previous.sequenceNumber - 1,
      });
    }
    const observed = frame.players.filter((player) => player.positionObserved).length;
    playerSamples += frame.players.length;
    observedSamples += observed;
    if (observed === 0) framesWithoutCoords += 1;
    if (frame.sequenceNumber <= SPARSE_SEQUENCE_LIMIT) {
      earlyFrames += 1;
      if (observed === 0) earlyWithoutCoords += 1;
    }
  });
  const sparseWarning = earlyWithoutCoords > 0
    ? {
      sequenceLimit: SPARSE_SEQUENCE_LIMIT,
      earlyFrames,
      framesWithoutCoordinates: earlyWithoutCoords,
      message: `Sequence 1-${SPARSE_SEQUENCE_LIMIT}: ${earlyWithoutCoords} of ${earlyFrames} early frames have no player coordinates.`,
    }
    : null;
  return {
    frameCount: frames.length,
    sequenceGaps,
    playerSamples,
    observedSamples,
    missingCoords: playerSamples - observedSamples,
    framesWithoutCoords,
    coordinateCoveragePct: playerSamples > 0 ? roundTo((observedSamples * 100) / playerSamples, 1) : 0,
    sparseWarning,
  };
}

function aliveCountBySide(frame) {
  const counts = { blue: 0, red: 0 };
  for (const player of frame.players) {
    if (SIDES.includes(player.side) && player.alive === true) counts[player.side] += 1;
  }
  return counts;
}

function sumBySide(frame, key) {
  const totals = { blue: 0, red: 0 };
  for (const player of frame.players) {
    if (SIDES.includes(player.side) && typeof player[key] === "number") totals[player.side] += player[key];
  }
  return totals;
}

function sectorOf(position) {
  const third = MAP_SIZE / 3;
  const column = Math.min(2, Math.max(0, Math.floor(position.x / third)));
  const row = Math.min(2, Math.max(0, Math.floor(position.y / third)));
  return `${SECTOR_ROWS[row]}-${SECTOR_COLUMNS[column]}`;
}

export function buildTacticalBriefing(frames) {
  const draft = { pick: { blue: [], red: [] }, ban: { blue: [], red: [] } };
  const structuresLost = { blue: 0, red: 0 };
  const seenStructures = new Set();
  const sectorCounts = { blue: new Map(), red: new Map() };
  const sampleTotals = { blue: 0, red: 0 };
  for (const frame of frames) {
    for (const event of frame.events ?? []) {
      if ((event.kind === "pick" || event.kind === "ban") && SIDES.includes(event.side) && event.name) {
        const names = draft[event.kind][event.side];
        if (!names.includes(event.name)) names.push(event.name);
      }
      if (event.kind === "structure" && event.lostSide) {
        const key = `${frame.gameId}|${event.structure}`;
        if (seenStructures.has(key)) continue;
        seenStructures.add(key);
        structuresLost[event.lostSide] += 1;
      }
    }
    for (const player of frame.players) {
      if (!SIDES.includes(player.side) || !player.positionObserved || !player.position) continue;
      const sector = sectorOf(player.position);
      const counts = sectorCounts[player.side];
      counts.set(sector, (counts.get(sector) ?? 0) + 1);
      sampleTotals[player.side] += 1;
    }
  }
  const dominantSectors = SIDES.map((side) => {
    const entries = [...sectorCounts[side].entries()].sort((left, right) => right[1] - left[1] || compareText(left[0], right[0]));
    if (entries.length === 0) return { side, sector: null, sampleShare: null, observedSamples: 0 };
    const [sector, count] = entries[0];
    return { side, sector, sampleShare: roundTo(count / sampleTotals[side], 3), observedSamples: sampleTotals[side] };
  });
  const checkpoints = frames.length === 0 ? [] : CHECKPOINT_FRACTIONS.map((fraction) => {
    const frame = frames[Math.floor((frames.length - 1) * fraction)];
    const gold = sumBySide(frame, "money");
    const netWorth = sumBySide(frame, "netWorth");
    const loadoutValue = sumBySide(frame, "loadoutValue");
    const alive = aliveCountBySide(frame);
    return {
      fraction,
      sequenceNumber: frame.sequenceNumber,
      gold,
      goldDelta: gold.blue - gold.red,
      netWorth,
      netWorthDelta: netWorth.blue - netWorth.red,
      loadoutValue,
      loadoutDelta: loadoutValue.blue - loadoutValue.red,
      alive,
      aliveDelta: alive.blue - alive.red,
    };
  });
  return {
    source: "rule-based",
    draft,
    checkpoints,
    structuresLost,
    dominantSectors,
  };
}

export function buildWhatWentWrong(frames, options = {}) {
  const isolatedDistance = options.isolatedDeathDistance ?? DEFAULT_ISOLATED_DEATH_DISTANCE;
  const unspentGold = options.unspentGold ?? DEFAULT_UNSPENT_GOLD;
  const issues = [];
  const seenDeaths = new Set();
  const seenStructures = new Set();
  const unspent = new Map();
  for (const frame of frames) {
    const alive = aliveCountBySide(frame);
    for (const event of frame.events ?? []) {
      if (event.kind === "kill") {
        const key = `${frame.gameId}|${event.victimId}`;
        if (seenDeaths.has(key)) continue;
        seenDeaths.add(key);
        const victim = frame.players.find((player) => player.id === event.victimId);
        if (!victim?.position || !SIDES.includes(victim.side)) continue;
        let nearest = null;
        for (const ally of frame.players) {
          if (ally.id === victim.id || ally.side !== victim.side || ally.alive !== true || !ally.position) continue;
          const distance = Math.hypot(ally.position.x - victim.position.x, ally.position.y - victim.position.y);
          if (nearest === null || distance < nearest) nearest = distance;
        }
        if (nearest !== null && nearest > isolatedDistance) {
          issues.push({
            ruleId: "isolated-death",
            gameId: frame.gameId,
            sequenceNumber: frame.sequenceNumber,
            playerId: victim.id,
            side: victim.side,
            metric: { name: "nearestAllyDistance", value: roundTo(nearest, 1) },
            threshold: { name: "isolatedDeathDistance", value: isolatedDistance },
            label: `Isolated death for ${victim.name || victim.id}: nearest alive ally ${roundTo(nearest, 1)} units away.`,
          });
        }
      } else if (event.kind === "structure" && event.lostSide) {
        const key = `${frame.gameId}|${event.structure}`;
        if (seenStructures.has(key)) continue;
        seenStructures.add(key);
        const opponent = event.lostSide === "blue" ? "red" : "blue";
        const advantage = alive[event.lostSide] - alive[opponent];
        if (advantage > 0) {
          issues.push({
            ruleId: "structure-loss-while-ahead",
            gameId: frame.gameId,
            sequenceNumber: frame.sequenceNumber,
            side: event.lostSide,
            structure: event.structure,
            metric: { name: "aliveAdvantage", value: advantage },
            threshold: { name: "minAliveAdvantage", value: 1 },
            label: `${event.structure} lost while ${event.lostSide} had ${advantage} more alive players.`,
          });
        }
      }
    }
    for (const player of frame.players) {
      if (player.alive !== true || typeof player.money !== "number" || player.money < unspentGold) continue;
      const key = `${frame.gameId}|${player.id}`;
      const entry = unspent.get(key) ?? { frame, player, frames: 0, maxMoney: 0 };
      entry.frames += 1;
      entry.maxMoney = Math.max(entry.maxMoney, player.money);
      unspent.set(key, entry);
    }
  }
  for (const entry of unspent.values()) {
    issues.push({
      ruleId: "unspent-gold-while-alive",
      gameId: entry.frame.gameId,
      sequenceNumber: entry.frame.sequenceNumber,
      playerId: entry.player.id,
      side: entry.player.side,
      metric: { name: "maxUnspentGold", value: entry.maxMoney },
      threshold: { name: "unspentGold", value: unspentGold },
      label: `${entry.player.name || entry.player.id} held up to ${entry.maxMoney} unspent gold while alive in ${entry.frames} frame(s).`,
    });
  }
  const coverage = coverageReport(frames);
  if (coverage.framesWithoutCoords > 0) {
    issues.push({
      ruleId: "missing-coordinates",
      sequenceNumber: null,
      metric: { name: "framesWithoutCoordinates", value: coverage.framesWithoutCoords },
      threshold: { name: "requiredCoordinateFrames", value: 1 },
      fallbackReason: "Missing coordinates in feed; positional rules were not evaluated for those frames.",
      label: `${coverage.framesWithoutCoords} frame(s) lack player coordinates; positional analysis is unavailable for those frames.`,
    });
  }
  if (frames.length > 0 && frames.every((frame) => !frame.players.some((player) => typeof player.money === "number"))) {
    issues.push({
      ruleId: "missing-economy-snapshots",
      sequenceNumber: frames.at(-1).sequenceNumber,
      metric: { name: "economySnapshots", value: 0 },
      threshold: { name: "requiredEconomySnapshots", value: 1 },
      fallbackReason: "Missing economy snapshots in feed; gold-based findings were not evaluated.",
      label: "Economy snapshots are unavailable in this feed; gold-based analysis cannot be evaluated.",
    });
  }
  for (const gap of coverage.sequenceGaps) {
    issues.push({
      ruleId: "sequence-gap",
      gameId: gap.gameId,
      sequenceNumber: gap.beforeSequence,
      metric: { name: "missingSequences", value: gap.missing },
      threshold: { name: "minimumGap", value: 1 },
      label: `Sequence gap of ${gap.missing} between ${gap.afterSequence} and ${gap.beforeSequence}.`,
    });
  }
  if (coverage.sparseWarning) {
    issues.push({
      ruleId: "coverage-sparse-early",
      sequenceNumber: null,
      metric: { name: "framesWithoutCoordinates", value: coverage.sparseWarning.framesWithoutCoordinates },
      threshold: { name: "sequenceLimit", value: coverage.sparseWarning.sequenceLimit },
      label: coverage.sparseWarning.message,
    });
  }
  return { source: "rule-based", issues };
}

const ISSUE_SEVERITY = new Map([
  ["structure-loss-while-ahead", { severity: "high", rank: 3, category: "macro" }],
  ["isolated-death", { severity: "high", rank: 3, category: "tactical" }],
  ["unspent-gold-while-alive", { severity: "medium", rank: 2, category: "economy" }],
  ["missing-economy-snapshots", { severity: "low", rank: 1, category: "coverage" }],
  ["missing-coordinates", { severity: "low", rank: 1, category: "coverage" }],
  ["coverage-sparse-early", { severity: "low", rank: 1, category: "coverage" }],
]);

/**
 * Group and rank rule-based findings for UI display, excluding sequence-gap
 * entries (which belong in the top Feed Integrity bar).
 */
export function summarizeWhatWentWrong(wrongOrIssues, { limit = 6 } = {}) {
  const rawIssues = Array.isArray(wrongOrIssues) ? wrongOrIssues : (wrongOrIssues?.issues ?? []);
  const sequenceGaps = rawIssues.filter((issue) => issue?.ruleId === "sequence-gap");
  const filtered = rawIssues.filter((issue) => issue && issue.ruleId !== "sequence-gap");

  const groups = new Map();
  for (const issue of filtered) {
    const meta = ISSUE_SEVERITY.get(issue.ruleId) ?? { severity: "medium", rank: 2, category: "general" };
    const groupKey = meta.category === "coverage"
      ? String(issue.ruleId)
      : `${issue.ruleId}|${issue.side ?? "match"}`;
    const existing = groups.get(groupKey);
    const metricValue = Number(issue.metric?.value);
    const numericMetric = Number.isFinite(metricValue) ? metricValue : 0;
    if (!existing) {
      groups.set(groupKey, {
        ...issue,
        severity: meta.severity,
        rank: meta.rank,
        category: meta.category,
        count: 1,
        maxMetricValue: numericMetric,
        items: [issue],
      });
    } else {
      existing.count += 1;
      existing.items.push(issue);
      if (numericMetric > existing.maxMetricValue) {
        existing.maxMetricValue = numericMetric;
        existing.metric = issue.metric;
        existing.label = issue.label;
      }
    }
  }

  const ranked = [...groups.values()].sort((left, right) =>
    right.rank - left.rank
    || right.count - left.count
    || right.maxMetricValue - left.maxMetricValue
    || compareText(left.ruleId ?? "", right.ruleId ?? "")
    || compareText(left.side ?? "", right.side ?? ""));

  const safeLimit = Math.max(1, Number(limit) || 6);
  return {
    totalRawIssues: filtered.length,
    sequenceGapCount: sequenceGaps.length,
    groupedIssues: ranked,
    visibleIssues: ranked.slice(0, safeLimit),
    hiddenCount: Math.max(0, ranked.length - safeLimit),
  };
}
