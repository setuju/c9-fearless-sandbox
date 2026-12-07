const GRID_EVENT_TYPES = /^(team-(picked|banned)-character|player-(completed-increaseLevel|purchased-item|sold-item|lost-item|acquired-item|!purchased-item|pickedUp-item|killed-player|multikilled-player|completed-slay.*|completed-destroy.*|used-ability)|game-respawned-player|team-won-game|series-ended-game)$/i;
const MAX_FILE_BYTES = 256 * 1024 * 1024;
const RESPAWN_CONTEXT_WINDOW_SECONDS = 60;

function addReference(references, type, value) {
  if (value !== undefined && value !== null && String(value)) references.add(`${type}:${value}`);
}

function entityState(entity) {
  return entity?.state && typeof entity.state === "object" ? entity.state : {};
}

function gameReferences(event) {
  const ids = new Set();
  const sequences = new Set();
  const actor = entityState(event.actor);
  const target = entityState(event.target);
  for (const state of [actor, target]) {
    addReference(ids, "id", state.game?.id ?? state.gameId);
    addReference(sequences, "sequence", state.game?.sequenceNumber);
  }
  if (event.target?.type === "game") {
    addReference(ids, "id", target.id);
    addReference(sequences, "sequence", target.sequenceNumber);
  }
  addReference(ids, "id", event.gameId);
  addReference(sequences, "sequence", event.gameNumber);
  return { ids, sequences };
}

function gameStateReferences(game) {
  const references = new Set();
  addReference(references, "id", game?.id);
  addReference(references, "sequence", game?.sequenceNumber);
  return references;
}

function eventDeltaGames(event) {
  return [
    ...(event.seriesState?.games ?? []),
    ...(event.seriesStateDelta?.games ?? []),
  ];
}

function seriesGameStates(envelopes) {
  const states = new Map();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      for (const game of eventDeltaGames(event)) {
        const gameId = game?.id === undefined || game?.id === null ? null : String(game.id);
        const sequenceNumber = Number(game?.sequenceNumber);
        const key = gameId ?? (Number.isFinite(sequenceNumber) ? `sequence-${sequenceNumber}` : null);
        if (!key) continue;
        const current = states.get(key) ?? { gameId: gameId ?? key, gameNumber: Number.isFinite(sequenceNumber) ? sequenceNumber : null, startedAt: null, patch: null, goldSnapshots: [] };
        current.gameNumber ??= Number.isFinite(sequenceNumber) ? sequenceNumber : null;
        current.startedAt ??= game?.startedAt ?? game?.started_at ?? null;
        current.patch ??= game?.patch ?? null;
        current.references = new Set([...(current.references ?? []), ...gameStateReferences(game)]);
        states.set(key, current);
      }
    }
  }
  return [...states.values()];
}

function uploadedFullStateGoldSnapshot(game) {
  const timeSec = toSeconds(game?.clock ?? game?.game?.clock);
  const teams = Array.isArray(game?.teams) ? game.teams : [];
  if (timeSec === null) return null;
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

function toSeconds(clock) {
  if (clock && typeof clock === "object") {
    const seconds = Number(clock.currentSeconds);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null;
  }
  const parts = String(clock ?? "").match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!parts) return null;
  return parts[3] === undefined
    ? Number(parts[1]) * 60 + Number(parts[2])
    : Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

function championKey(name) {
  const lower = String(name ?? "").toLocaleLowerCase("en-US");
  const aliases = { "wukong": "MonkeyKing", "nunu & willump": "Nunu", "kai'sa": "Kaisa", "kha'zix": "Khazix", "kog'maw": "KogMaw", "rek'sai": "RekSai", "vel'koz": "VelKoz", "cho'gath": "Chogath", "bel'veth": "Belveth" };
  return aliases[lower] ?? (String(name ?? "").replace(/[^a-zA-Z0-9]/g, "") || null);
}

function normalizeEvent(envelope, event, eventIndex) {
  const actor = entityState(event.actor);
  const target = entityState(event.target);
  const actorGame = actor.game ?? {};
  const targetGame = target.game ?? {};
  const type = String(event.type ?? "unknown");
  const isDraft = type === "team-picked-character" || type === "team-banned-character";
  const kind = isDraft ? "draft"
    : /killed-player|multikilled-player/i.test(type) ? "combat"
      : /slay/i.test(type) ? "objective"
        : /destroy/i.test(type) ? "structure"
          : /item/i.test(type) ? "item"
            : /increaseLevel/i.test(type) ? "level"
              : /used-ability/i.test(type) ? "ability"
                : /respawn/i.test(type) ? "respawn"
                  : "result";
  const character = actor.character?.name ?? actor.characterName ?? null;
  const targetName = target.name ?? target.item?.name ?? target.character?.name ?? null;
  const player = actor.name ?? null;
  const label = isDraft
    ? `${type.includes("banned") ? "Ban" : "Pick"}: ${targetName ?? "unknown champion"}`
    : kind === "combat" ? `${player ?? character ?? "Player"} ${type.includes("multi") ? "multikill" : "killed"} ${target.name ?? "opponent"}`
      : kind === "item" ? `${player ?? character ?? "Player"} ${type.replace(/^player-/, "").replace(/-/g, " ")}${targetName ? ` · ${targetName}` : ""}`
        : kind === "objective" || kind === "structure" ? `${player ?? "Team"} · ${type.replace(/^player-completed-/, "").replace(/-/g, " ")}`
          : kind === "level" ? `${player ?? character ?? "Player"} gained a level`
            : kind === "ability" ? `${player ?? character ?? "Player"} used ${targetName ?? event.action?.name ?? "an ability"}`
              : type.replace(/-/g, " ");
  const occurredAt = String(envelope.occurredAt ?? "");
  const parsedAt = Date.parse(occurredAt);
  const startedAt = Date.parse(String(envelope.startedAt ?? ""));
  const clockSeconds = toSeconds(actorGame.clock ?? targetGame.clock);
  const timeSec = clockSeconds ?? (Number.isFinite(parsedAt) && Number.isFinite(startedAt)
    ? Math.max(0, Math.round((parsedAt - startedAt) / 1000))
    : null);
  const position = actorGame.position ?? actor.position;
  const stats = {};
  for (const key of ["money", "loadoutValue", "netWorth", "totalMoneyEarned", "currentHealth", "alive", "level"]) {
    const value = actorGame[key] ?? targetGame[key];
    if (value !== undefined && value !== null) stats[key] = value;
  }
  return {
    sequenceNumber: Number(envelope.sequenceNumber) || Number(event.sequenceNumber) || eventIndex + 1,
    eventIndex,
    occurredAt,
    timeSec,
    type,
    kind,
    label,
    side: String(actor.side ?? target.side ?? "").toLocaleLowerCase("en-US") || null,
    player,
    character,
    championKey: championKey(isDraft ? targetName : character),
    target: targetName,
    position: position && Number.isFinite(Number(position.x)) && Number.isFinite(Number(position.y))
      ? { x: Number(position.x), y: Number(position.y) }
      : null,
    stats,
    coachCue: "Uploaded GRID event for inspection; no outcome or empirical rate has been verified.",
  };
}

function playerEntityId(entity) {
  if (entity?.type !== "player") return null;
  return String(entityState(entity).id ?? entity.id ?? "") || null;
}

function envelopeSeconds(envelope) {
  const parsedAt = Date.parse(String(envelope.occurredAt ?? ""));
  return Number.isFinite(parsedAt) ? parsedAt / 1000 : null;
}

function recordDeath(recentDeaths, envelope, event) {
  const victimId = playerEntityId(event.target);
  const time = envelopeSeconds(envelope);
  if (!victimId || time === null) return;
  const victim = entityState(event.target);
  const state = { id: victimId };
  for (const key of ["name", "side", "character", "characterName"]) {
    if (victim[key] !== undefined && victim[key] !== null) state[key] = victim[key];
  }
  recentDeaths.set(victimId, { time, state });
}

function normalizeRespawnEvent(envelope, event, eventIndex, recentDeaths) {
  const observed = normalizeEvent(envelope, event, eventIndex);
  const eventEntity = [event.target, event.actor].find(playerEntityId);
  let state = null;
  let inferred = false;
  if (eventEntity) {
    const playerId = playerEntityId(eventEntity);
    recentDeaths.delete(playerId);
    state = { ...entityState(eventEntity), id: playerId };
  } else {
    const time = envelopeSeconds(envelope);
    let closest = null;
    if (time !== null) {
      for (const [victimId, death] of recentDeaths) {
        const elapsed = time - death.time;
        if (elapsed < 0 || elapsed > RESPAWN_CONTEXT_WINDOW_SECONDS) continue;
        if (!closest || elapsed < closest.elapsed) closest = { victimId, elapsed, state: death.state };
      }
    }
    if (closest) {
      recentDeaths.delete(closest.victimId);
      state = closest.state;
      inferred = true;
    }
  }
  const resolved = state
    ? normalizeEvent(envelope, { ...event, actor: { type: "player", state }, target: null }, eventIndex)
    : null;
  if (!resolved || (!resolved.player && !resolved.character)) {
    return {
      ...observed,
      label: "Respawn · Context unavailable",
      player: null,
      character: null,
      championKey: null,
      playerContext: "unavailable",
      coachCue: `Context unavailable — this respawn event did not identify a player and no recorded kill within the previous ${RESPAWN_CONTEXT_WINDOW_SECONDS} seconds matched it. ${observed.coachCue}`,
    };
  }
  return {
    ...resolved,
    label: `${resolved.player ?? resolved.character} respawned${inferred ? " · inferred" : ""}`,
    playerContext: inferred ? "inferred" : "event",
    coachCue: inferred
      ? `${resolved.coachCue} Player inferred from the closest recorded kill within the previous ${RESPAWN_CONTEXT_WINDOW_SECONDS} seconds; the respawn event itself did not identify a player.`
      : resolved.coachCue,
  };
}

export function parseGridJsonl(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("The selected file is empty or contains no GRID events.");
  const envelopes = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    let envelope;
    try {
      envelope = JSON.parse(line);
    } catch {
      throw new Error(`Invalid GRID JSONL at line ${index + 1}.`);
    }
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope) || !Array.isArray(envelope.events)) {
      throw new Error(`Invalid GRID envelope at line ${index + 1}: expected an events array.`);
    }
    envelopes.push(envelope);
  }
  if (!envelopes.some((envelope) => envelope.events.some((event) => event && typeof event === "object" && GRID_EVENT_TYPES.test(String(event.type ?? ""))))) {
    throw new Error("The selected file contains no GRID events.");
  }
  return envelopes;
}

export function buildGridReplayGames(envelopes) {
  const games = seriesGameStates(envelopes);
  const timelineByGame = new Map(games.map((game) => [game.gameId, []]));
  const recentDeathsByGame = new Map();
  let eventIndex = 0;
  for (const envelope of envelopes) {
    for (const event of envelope.events ?? []) {
      if (!event || typeof event !== "object") continue;
      if (event.includesFullState === true) {
        for (const fullGame of event.seriesState?.games ?? []) {
          const fullGameId = fullGame?.id === undefined || fullGame?.id === null ? null : String(fullGame.id);
          const fullSequence = Number(fullGame?.sequenceNumber);
          const selectedGame = games.find((game) => (fullGameId && game.gameId === fullGameId)
            || (Number.isFinite(fullSequence) && game.gameNumber === fullSequence));
          const snapshot = uploadedFullStateGoldSnapshot(fullGame);
          if (selectedGame && snapshot) {
            const existingIndex = selectedGame.goldSnapshots.findIndex((entry) => entry.timeSec === snapshot.timeSec);
            if (existingIndex >= 0) selectedGame.goldSnapshots[existingIndex] = snapshot;
            else selectedGame.goldSnapshots.push(snapshot);
          }
        }
      }
      if (!GRID_EVENT_TYPES.test(String(event.type ?? ""))) continue;
      const { ids, sequences } = gameReferences(event);
      const directReferences = new Set([...ids, ...sequences]);
      const deltaReferences = new Set(eventDeltaGames(event).flatMap((game) => [...gameStateReferences(game)]));
      let candidates = games.filter((game) => [...directReferences].some((reference) => game.references?.has(reference)));
      if (!candidates.length) candidates = games.filter((game) => [...deltaReferences].some((reference) => game.references?.has(reference)));
      if (candidates.length > 1) {
        const directIds = [...ids];
        const idCandidates = games.filter((game) => directIds.some((reference) => game.references?.has(reference)));
        if (idCandidates.length) candidates = idCandidates;
      }
      if (candidates.length > 1) continue;
      let selected = candidates[0];
      if (!selected) {
        const reference = [...ids][0] ?? [...sequences][0] ?? [...deltaReferences][0];
        if (!reference) continue;
        const [type, value] = reference.split(":", 2);
        const gameId = type === "id" ? value : `sequence-${value}`;
        selected = games.find((game) => game.gameId === gameId);
        if (!selected) {
          selected = { gameId, gameNumber: type === "sequence" ? Number(value) || null : null, references: new Set([...directReferences, ...deltaReferences]), seriesId: envelope.seriesId ?? null, startedAt: envelope.startedAt ?? null, patch: envelope.patch ?? null, goldSnapshots: [] };
          games.push(selected);
          timelineByGame.set(gameId, []);
        }
      }
      const timeline = timelineByGame.get(selected.gameId);
      if (!recentDeathsByGame.has(selected.gameId)) recentDeathsByGame.set(selected.gameId, new Map());
      const recentDeaths = recentDeathsByGame.get(selected.gameId);
      if (/^game-respawned-player$/i.test(String(event.type))) {
        timeline.push(normalizeRespawnEvent(envelope, event, eventIndex, recentDeaths));
      } else {
        if (/^player-killed-player$/i.test(String(event.type))) recordDeath(recentDeaths, envelope, event);
        timeline.push(normalizeEvent(envelope, event, eventIndex));
      }
      eventIndex += 1;
      selected.seriesId ??= envelope.seriesId ?? null;
      selected.startedAt ??= envelope.startedAt ?? null;
      selected.patch ??= envelope.patch ?? null;
    }
  }
  return games
    .map((game) => ({ ...game, goldSnapshots: [...(game.goldSnapshots ?? [])].sort((left, right) => left.timeSec - right.timeSec), timeline: timelineByGame.get(game.gameId) ?? [] }))
    .filter((game) => game.timeline.length > 0)
    .sort((left, right) => (left.gameNumber ?? Number.MAX_SAFE_INTEGER) - (right.gameNumber ?? Number.MAX_SAFE_INTEGER) || left.gameId.localeCompare(right.gameId));
}

export function buildUploadedReplay(game, gameCount = 1, stream = {}) {
  const limitations = [
    "Uploaded feeds do not include locally verified session metadata or a trusted roster.",
    "This replay is unverified: no winner, win/loss attribution, or empirical rate is inferred from the upload.",
  ];
  return {
    game: {
      gameId: game.gameId,
      gameNumber: game.gameNumber ?? 1,
      seriesId: game.seriesId ?? "uploaded series",
      patch: game.patch ?? null,
      startedAt: game.startedAt ?? null,
      teams: [{ name: "Blue side" }, { name: "Red side" }],
      outcomeVerified: false,
      validityReasons: ["Uploaded GRID file; metadata verification is unavailable in the browser."],
    },
    analysis: { mistakeAnalysis: null, byTeam: [], limitations, situationalGuidance: [] },
    timeline: game.timeline,
    goldSnapshots: Array.isArray(game.goldSnapshots) ? game.goldSnapshots : [],
    goldSnapshotSource: "Uploaded GRID full-state cumulative team gold; unverified feed",
    stream: {
      envelopesRead: Number(stream.envelopesRead) || 0,
      relevantEvents: game.timeline.length,
      maxLineCharacters: Number(stream.maxLineCharacters) || 0,
    },
    roleMetadataLimit: "Uploaded browser replay · unverified; no empirical outcome analysis",
    sourceNote: gameCount > 1 ? `Selected game from an upload containing ${gameCount} games.` : "Uploaded GRID file · browser-only, unverified replay.",
  };
}

export async function decodeGridFile(fileName, data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.byteLength === 0) throw new Error("The selected file is empty.");
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error("The selected file exceeds the 256 MiB browser safety limit.");
  const compressed = String(fileName ?? "").toLocaleLowerCase("en-US").endsWith(".zst");
  if (!compressed && !String(fileName ?? "").toLocaleLowerCase("en-US").endsWith(".jsonl")) {
    throw new Error("Invalid file format. Choose a .jsonl or .zst GRID series file.");
  }
  let contents = bytes;
  if (compressed) {
    try {
      const { decompress } = await import("./fzstd.mjs");
      contents = decompress(bytes);
    } catch (error) {
      throw new Error(`Failed to decompress the Zstandard file: ${error.message}`);
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(contents);
  } catch {
    throw new Error("Invalid file format: the GRID JSONL file is not valid UTF-8.");
  }
}