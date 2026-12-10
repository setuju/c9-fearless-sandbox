function normalizeChampion(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function roleMap(championRoles) {
  return championRoles?.champions ?? championRoles ?? {};
}

function profileFor(name, championRoles, fallbackLog) {
  const entry = Object.entries(roleMap(championRoles)).find(([candidate]) => normalizeChampion(candidate) === normalizeChampion(name))?.[1];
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

function timeSeconds(event) {
  const rawTime = event?.timeSec;
  if (rawTime !== null && rawTime !== undefined && String(rawTime).trim() !== ""
    && Number.isFinite(Number(rawTime))) return Number(rawTime);
  const clock = String(event.stats?.clock ?? "");
  const parts = clock.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!parts) return null;
  return parts[3] === undefined
    ? Number(parts[1]) * 60 + Number(parts[2])
    : Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

function eventProvenance(event) {
  const eventIndex = event?.eventIndex ?? null;
  const sequenceNumber = event?.sequenceNumber ?? null;
  if (eventIndex === null && sequenceNumber === null) return null;
  return {
    kind: "event",
    eventIndex,
    sequenceNumber,
    eventType: event?.type ?? null,
    timeSec: timeSeconds(event),
  };
}

function distance(left, right) {
  if (!hasPosition(left) || !hasPosition(right)) return null;
  const x = Number(left.x) - Number(right.x);
  const y = Number(left.y) - Number(right.y);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.hypot(x, y) : null;
}

function hasPosition(position) {
  const validCoordinate = (value) => value !== null && value !== undefined
    && String(value).trim() !== "" && Number.isFinite(Number(value));
  return position !== null && position !== undefined
    && validCoordinate(position.x) && validCoordinate(position.y);
}

function normalizeKills(game, timeline) {
  const source = Array.isArray(game.kills) ? game.kills : timeline
    .filter((event) => /killed-player|multikilled-player/i.test(event.type))
    .map((event) => ({
      timeSec: timeSeconds(event),
      killerId: event.playerId,
      killerTeamId: event.teamId,
      killerPos: event.killerPos ?? event.stats?.position ?? null,
      victimId: event.targetPlayerId,
      victimTeamId: event.targetTeamId,
      victimPos: event.victimPos ?? event.targetPosition ?? null,
      distanceUnits: event.distanceUnits ?? distance(event.killerPos ?? event.stats?.position, event.victimPos ?? event.targetPosition),
      killerRole: event.role,
      victimRole: event.targetRole,
      eventIndex: event.eventIndex,
      sequenceNumber: event.sequenceNumber,
      type: event.type,
    }));
  const seen = new Set();
  return source.filter((kill) => {
    const time = timeSeconds(kill);
    if (time === null) return false;
    const key = `${kill.killerId}:${kill.victimId}:${Math.floor(time)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((kill) => ({ ...kill, timeSec: timeSeconds(kill) }));
}

function roleByPlayer(game, championRoles, fallbackLog) {
  const roles = new Map();
  for (const pick of game.picks ?? []) {
    const profile = profileFor(pick.character ?? pick.champion, championRoles, fallbackLog);
    const role = pick.role ?? (profile.roles.length === 1 ? profile.roles[0] : null);
    if (pick.playerId && role) roles.set(String(pick.playerId), String(role).toLocaleUpperCase("en-US"));
  }
  return roles;
}

function normalizePositions(game, timeline) {
  if (Array.isArray(game.positionTracks)) return game.positionTracks;
  const samples = new Map();
  for (const event of timeline) {
    if (!/increaseLevel/i.test(event.type) || !event.playerId || !event.stats?.position) continue;
    const timeSec = timeSeconds(event);
    if (timeSec === null) continue;
    const key = `${event.playerId}:${Math.floor(timeSec / 30)}`;
    if (!samples.has(key)) samples.set(key, {
      timeSec,
      playerId: event.playerId,
      teamId: event.teamId,
      x: Number(event.stats.position.x),
      y: Number(event.stats.position.y),
    });
  }
  return [...samples.values()];
}

function normalizeObjectives(game, timeline) {
  if (Array.isArray(game.objectives)) return game.objectives;
  return timeline.filter((event) => /slay/i.test(event.type)).map((event) => ({
    type: event.type,
    timeSec: timeSeconds(event),
    eventIndex: event.eventIndex,
    sequenceNumber: event.sequenceNumber,
    playerId: event.playerId,
    teamId: event.teamId,
    pos: event.stats?.position ?? null,
  }));
}

function inventoryAt25(game) {
  const tracks = game.inventoryTracks ?? game.inventoriesAt25 ?? [];
  const atTwentyFive = tracks.filter((entry) => Number(entry.timeSec) <= 25 * 60).at(-1);
  if (atTwentyFive) return {
    entries: atTwentyFive.players ?? atTwentyFive.inventory ?? [],
    observedAt25: true,
    timeSec: Number(atTwentyFive.timeSec),
  };
  return { entries: game.finalInventory ?? [], observedAt25: false, timeSec: null };
}

function buildMistakes(game, kills, positions, objectives, roleById, fallbackLog, skippedRules) {
  const mistakes = [];
  for (const kill of kills) {
    if (kill.timeSec >= 8 * 60 || !kill.victimId || !kill.victimTeamId) continue;
    const traded = kills.some((other) => other !== kill
      && other.killerTeamId === kill.victimTeamId
      && Math.abs(other.timeSec - kill.timeSec) <= 20);
    if (traded) continue;
    const role = kill.victimRole ?? roleById.get(String(kill.victimId)) ?? null;
    mistakes.push({
      type: "early_death",
      timeSec: kill.timeSec,
      playerId: kill.victimId,
      role,
      teamId: kill.victimTeamId,
      confidence: "high",
      provenance: eventProvenance(kill),
      evidence: { killerId: kill.killerId, killerTeamId: kill.killerTeamId, distanceUnits: kill.distanceUnits },
      remediation: `${role ?? "The player"} should preserve a safe route and track missing opponents; review the wave and nearby vision before contesting the next early trade.`,
    });
  }

  if (!positions.length) {
    skippedRules.push({ rule: "objective_lost_uncontested", skipped: "no_position_data" });
    skippedRules.push({ rule: "turret_plate_lost_alone", skipped: "no_position_data" });
  } else {
    for (const objective of objectives) {
      if (!Number.isFinite(Number(objective.timeSec)) || !objective.teamId || !objective.pos) continue;
      const affectedTeamId = (game.teams ?? []).find((team) => String(team.id ?? team) !== String(objective.teamId))?.id
        ?? (game.teams ?? []).find((team) => String(team) !== String(objective.teamId));
      if (!affectedTeamId) continue;
      const nearbyFriendly = positions.some((track) => String(track.teamId) === String(affectedTeamId)
        && Number(track.timeSec) >= Number(objective.timeSec) - 15
        && Number(track.timeSec) <= Number(objective.timeSec)
        && distance(track, objective.pos) <= 2000);
      if (!nearbyFriendly) {
        mistakes.push({
          type: "objective_lost_uncontested",
          timeSec: Number(objective.timeSec),
          playerId: objective.playerId ?? null,
          role: objective.playerId ? roleById.get(String(objective.playerId)) ?? null : null,
          teamId: affectedTeamId,
          confidence: "medium",
          provenance: eventProvenance(objective),
          evidence: { objectiveType: objective.type, securedByTeamId: objective.teamId, radiusUnits: 2000, lookbackSec: 15 },
          remediation: "Scout objective setup earlier, keep a teammate in contest range, or trade cross-map deliberately instead of yielding the objective without nearby support.",
        });
      }
    }
    for (const event of game.structures ?? []) {
      if (!/turret.?plate/i.test(String(event.type ?? "")) || !Number.isFinite(Number(event.timeSec)) || !event.pos || !event.teamId) continue;
      const affectedTeamId = (game.teams ?? []).find((team) => String(team.id ?? team) !== String(event.teamId))?.id
        ?? (game.teams ?? []).find((team) => String(team) !== String(event.teamId));
      if (!affectedTeamId) continue;
      const nearbyFriendly = positions.some((track) => String(track.teamId) === String(affectedTeamId)
        && Number(track.timeSec) >= Number(event.timeSec) - 10
        && Number(track.timeSec) <= Number(event.timeSec)
        && distance(track, event.pos) <= 1500);
      if (!nearbyFriendly) {
        mistakes.push({
          type: "turret_plate_lost_alone",
          timeSec: Number(event.timeSec),
          playerId: event.playerId ?? null,
          role: event.playerId ? roleById.get(String(event.playerId)) ?? null : null,
          teamId: affectedTeamId,
          confidence: "medium",
          provenance: eventProvenance(event),
          evidence: { structureType: event.type, destroyedByTeamId: event.teamId, radiusUnits: 1500, lookbackSec: 10 },
          remediation: "Track the opposing wave and jungle position; defend the plate with nearby numbers or concede it only when the cross-map trade is favorable.",
        });
      }
    }
  }

  const inventory = inventoryAt25(game);
  for (const player of inventory.entries) {
    const itemCount = new Set((player.itemIds ?? player.items?.map((item) => item.id) ?? []).map(String)).size;
    if (itemCount >= 3 || !player.playerId) continue;
    mistakes.push({
      type: "item_spike_missed",
      timeSec: 25 * 60,
      playerId: player.playerId,
      role: roleById.get(String(player.playerId)) ?? null,
      teamId: player.teamId ?? null,
      confidence: "low",
      provenance: {
        kind: "snapshot",
        snapshot: inventory.observedAt25 ? "minute-25-inventory" : "final-inventory-proxy",
        timeSec: inventory.timeSec,
        playerId: player.playerId,
      },
      evidence: {
        observedItemEntries: itemCount,
        inventoryObservedAt25: inventory.observedAt25,
        note: inventory.observedAt25
          ? "Inventory snapshot nearest minute 25; item completion classification is unavailable."
          : "Final inventory used as a low-confidence proxy; it does not establish purchase timing or completed-item status at minute 25.",
      },
      remediation: "Review the minute-25 recall and gold spend; prioritize completing a role-appropriate item spike before the next objective setup, while treating this as a low-confidence inventory cue.",
    });
  }
  if (inventory.entries.length && !inventory.observedAt25) {
    skippedRules.push({ rule: "item_spike_missed", skipped: "final_inventory_is_not_a_minute_25_snapshot" });
  }
  return mistakes;
}

function buildWinCauses(game, kills, roleById, objectives) {
  if (!game.outcomeVerified) return [];
  const winnerTeamId = String(game.winnerTeamId ?? "");
  const causes = [];
  const teams = (game.teams ?? []).map((team) => typeof team === "string" ? { id: team } : team);
  const teamIds = teams.map((team) => String(team.id ?? "")).filter(Boolean);
  const killCounts = new Map(teamIds.map((teamId) => [teamId, kills.filter((kill) => kill.killerTeamId === teamId && kill.timeSec <= 15 * 60).length]));
  const winnerEarlyKills = killCounts.get(winnerTeamId) ?? 0;
  const loserEarlyKills = Math.max(0, ...teamIds.filter((teamId) => teamId !== winnerTeamId).map((teamId) => killCounts.get(teamId) ?? 0));
  if (winnerEarlyKills - loserEarlyKills > 2) {
    causes.push({ type: "early_lead", teamId: winnerTeamId, evidence: { winnerKillsAt15: winnerEarlyKills, opponentKillsAt15: loserEarlyKills } });
  }

  const firstObjectives = new Map();
  for (const objective of [...objectives].sort((left, right) => Number(left.timeSec) - Number(right.timeSec))) {
    const type = String(objective.type ?? "").toLocaleLowerCase("en-US");
    if (/void.?grub/.test(type) && !firstObjectives.has("voidGrub")) firstObjectives.set("voidGrub", objective);
    if (/rift.?herald/.test(type) && !firstObjectives.has("riftHerald")) firstObjectives.set("riftHerald", objective);
    if (/baron/.test(type) && !firstObjectives.has("baron")) firstObjectives.set("baron", objective);
  }
  const winnerMajor = [...firstObjectives.values()].filter((objective) => String(objective.teamId) === winnerTeamId).length;
  const winnerDragons = objectives.filter((objective) => /drake|dragon/i.test(String(objective.type ?? ""))
    && String(objective.teamId) === winnerTeamId).length;
  if (winnerMajor >= 2 && winnerDragons >= 2) {
    causes.push({ type: "objective_dominance", teamId: winnerTeamId, evidence: { majorObjectives: winnerMajor, dragons: winnerDragons } });
  }

  const fullInventory = game.finalInventory ?? [];
  const completedBy30 = fullInventory.filter((entry) => entry.timeSec !== null && entry.timeSec !== undefined
    && Number.isFinite(Number(entry.timeSec))
    && Number(entry.timeSec) <= 30 * 60 && new Set((entry.itemIds ?? []).map(String)).size >= 5);
  if (completedBy30.filter((entry) => String(entry.teamId) === winnerTeamId).length >= 5) {
    causes.push({ type: "full_item_completion", teamId: winnerTeamId, evidence: { playersByMinute30: 5 } });
  }

  const gankKills = kills.filter((kill) => {
    const killerRole = kill.killerRole ?? roleById.get(String(kill.killerId));
    const victimRole = kill.victimRole ?? roleById.get(String(kill.victimId));
    return String(kill.killerTeamId) === winnerTeamId
      && hasPosition(kill.killerPos)
      && hasPosition(kill.victimPos)
      && Number.isFinite(Number(kill.distanceUnits))
      && ["JUNGLE", "SUPPORT"].includes(String(killerRole).toLocaleUpperCase("en-US"))
      && !["JUNGLE", "SUPPORT"].includes(String(victimRole).toLocaleUpperCase("en-US"))
      && Number(kill.distanceUnits) <= 900;
  });
  const winnerKills = kills.filter((kill) => String(kill.killerTeamId) === winnerTeamId).length;
  const gankRatio = winnerKills ? gankKills.length / winnerKills : 0;
  if (gankKills.length >= 3 && gankRatio >= 0.6) {
    causes.push({
      type: "gank_efficiency",
      teamId: winnerTeamId,
      displayedGankKillCount: Math.min(5, gankKills.length),
      evidence: { gankKills, rawGankKillCount: gankKills.length, gankShareOfKills: gankRatio },
    });
  }
  return causes;
}

function normalizedDraftPicks(game) {
  if (Array.isArray(game.picks)) return game.picks;
  return (game.draftActions ?? []).filter((action) => String(action.type).toLocaleLowerCase("en-US") === "pick").map((action) => ({
    teamId: action.teamId,
    character: action.character,
    role: action.role,
    slot: action.slot,
  }));
}

function historicalGamesForTeam(profilesByTeam, teamId) {
  const entries = profilesByTeam instanceof Map ? profilesByTeam.get(String(teamId)) : profilesByTeam?.[String(teamId)];
  if (Array.isArray(entries)) return entries;
  if (Array.isArray(entries?.games)) return entries.games;
  return [];
}

function pickRole(pick, championRoles) {
  if (pick?.role) return String(pick.role).toLocaleUpperCase("en-US");
  const roles = profileFor(pick?.character ?? pick?.champion, championRoles, []).roles;
  return roles.length === 1 ? String(roles[0]).toLocaleUpperCase("en-US") : null;
}

function gameWonBy(game, teamId) {
  if (game.outcomeVerified === false || game.sessionValid === false || game.finished === false) return null;
  if (!game.winnerTeamId) return null;
  return String(game.winnerTeamId) === String(teamId);
}

export function analyzeWhatIf(game, championRoles, profilesByTeam) {
  if (!championRoles || typeof championRoles !== "object") return [];
  const actualGamePicks = normalizedDraftPicks(game);
  const results = [];
  for (const teamId of [...new Set(actualGamePicks.map((pick) => String(pick.teamId ?? "")).filter(Boolean))]) {
    const won = gameWonBy(game, teamId);
    if (won === null) continue;
    const profileGames = historicalGamesForTeam(profilesByTeam, teamId).filter((candidate) => (
      String(candidate.gameId ?? "") !== String(game.gameId ?? "")
        && gameWonBy(candidate, teamId) !== null
    ));
    if (profileGames.length < 3) continue;
    for (const actualPick of actualGamePicks.filter((pick) => String(pick.teamId ?? "") === teamId)) {
      const actualRole = pickRole(actualPick, championRoles);
      const slot = Number(actualPick.slot ?? actualPick.draftSlot ?? actualPick.sequenceNumber);
      if (!actualRole || !Number.isFinite(slot) || slot < 1) continue;
      const alternativesByChampion = new Map();
      for (const profileGame of profileGames) {
        const alternative = normalizedDraftPicks(profileGame).find((pick) => (
          String(pick.teamId ?? "") === teamId
            && pickRole(pick, championRoles) === actualRole
            && normalizeChampion(pick.character ?? pick.champion) !== normalizeChampion(actualPick.character ?? actualPick.champion)
            && Number.isFinite(Number(pick.slot ?? pick.draftSlot ?? pick.sequenceNumber))
            && Math.abs(Number(pick.slot ?? pick.draftSlot ?? pick.sequenceNumber) - slot) <= 2
        ));
        if (!alternative) continue;
        const champion = String(alternative.character ?? alternative.champion ?? "");
        if (!champion) continue;
        const key = normalizeChampion(champion);
        const record = alternativesByChampion.get(key) ?? { champion, wins: 0, sampleSize: 0 };
        record.sampleSize += 1;
        record.wins += Number(gameWonBy(profileGame, teamId));
        alternativesByChampion.set(key, record);
      }
      const alternatives = [...alternativesByChampion.values()]
        .map((alternative) => ({
          champion: alternative.champion,
          frequency: alternative.sampleSize,
          wins: alternative.wins,
          winRateWhenChosen: alternative.wins / alternative.sampleSize,
          sampleSize: alternative.sampleSize,
          source: "empirical",
        }))
        .sort((left, right) => right.frequency - left.frequency
          || left.champion.localeCompare(right.champion, "en-US"))
        .slice(0, 2);
      if (!alternatives.length) continue;
      const champion = String(actualPick.character ?? actualPick.champion ?? "Unknown champion");
      const alternativeText = alternatives.map((alternative) => (
        `${alternative.champion} at a similar slot in ${alternative.sampleSize} game${alternative.sampleSize === 1 ? "" : "s"} (${alternative.winRateWhenChosen * 100}% wins)`
      )).join("; ");
      results.push({
        gameNumber: game.gameNumber ?? null,
        slot,
        role: actualRole,
        teamId,
        actual: { champion, won },
        alternatives,
        narrative: `At slot ${slot} (${actualRole}) the team picked ${champion} and ${won ? "won" : "lost"}. Historical nearby picks included ${alternativeText}; this is a descriptive association, not a counterfactual outcome.`,
        confidence: alternatives.some((alternative) => alternative.sampleSize >= 3) ? "medium" : "low",
      });
    }
  }
  return results;
}

function observedEscort(game, championRoles) {
  const support = (game.picks ?? []).find((pick) => pickRole(pick, championRoles) === "SUPPORT");
  if (!support?.playerId) {
    return {
      recommendation: null,
      support: support?.character ?? support?.champion ?? null,
      sampleSize: 0,
      source: "heuristic",
      fallbackReason: "support_role_or_player_unavailable",
      rationale: "No unambiguous Support player is available in this replay; no route is inferred.",
      itemContext: "Item path is not represented by this positional escort observation.",
    };
  }
  const tracks = normalizePositions(game, game.timeline ?? game.events ?? [])
    .filter((track) => String(track.playerId) === String(support.playerId)
      && Number.isFinite(Number(track.timeSec)) && Number(track.timeSec) <= 8 * 60)
    .sort((left, right) => Number(left.timeSec) - Number(right.timeSec));
  const destination = tracks.map((track) => {
    if (!hasPosition(track)) return null;
    const x = Number(track.x);
    const y = Number(track.y);
    if (x >= 4000 && x <= 8000 && y >= 7000 && y <= 12000) return "MidFirst";
    if (x <= 4000) return "TopFirst";
    return null;
  }).find(Boolean) ?? null;
  return {
    recommendation: destination,
    observedDestination: destination,
    support: support.character ?? support.champion ?? null,
    sampleSize: destination ? 1 : 0,
    winRateWhenMidFirst: null,
    winRateWhenTopFirst: null,
    source: destination ? "empirical" : "heuristic",
    ...(destination ? {} : { fallbackReason: "no_position_data" }),
    rationale: destination
      ? `Observed the Support's first qualifying ${destination === "MidFirst" ? "mid" : "top-side"} position within eight minutes in this single GRID replay. This describes telemetry and is not a multi-game strategy recommendation or causal finding.`
      : "No qualifying early Support route position is available in this replay; no destination is inferred.",
    itemContext: "Item path is not represented by this positional escort observation.",
  };
}

export function analyzeGame(input, championRoles, profilesByTeam = null) {
  const game = input?.game ? { ...input.game, ...input, ...(input.analysis ?? {}) } : input ?? {};
  const timeline = game.timeline ?? game.events ?? [];
  const fallbackLog = [];
  const roles = roleByPlayer(game, championRoles, fallbackLog);
  const kills = normalizeKills(game, timeline);
  const positions = normalizePositions(game, timeline);
  const objectives = normalizeObjectives(game, timeline);
  const structures = Array.isArray(game.structures) ? game.structures : timeline
    .filter((event) => /destroyTurretPlate/i.test(event.type))
    .map((event) => ({
      type: event.type,
      timeSec: timeSeconds(event),
      eventIndex: event.eventIndex,
      sequenceNumber: event.sequenceNumber,
      playerId: event.playerId,
      teamId: event.teamId,
      pos: event.stats?.position ?? null,
    }));
  const positionsAvailable = positions.length > 0;
  const killsAvailable = game.dataAvailability?.kills !== false && (Array.isArray(game.kills) || timeline.some((event) => /killed-player|multikilled-player/i.test(event.type)));
  const finalInventoryAvailable = Array.isArray(game.finalInventory) && game.finalInventory.length > 0;
  const selected = {
    gameId: game.gameId ?? null,
    seriesId: game.seriesId ?? null,
    gameNumber: game.gameNumber ?? null,
    teams: game.teams ?? [],
    winnerTeamId: game.winnerTeamId ?? null,
    outcomeVerified: game.outcomeVerified ?? ((game.eligible === true
      || (game.finished === true && game.sessionValid === true))
      && Boolean(game.winnerTeamId)),
  };
  const dataAvailability = { positions: positionsAvailable, finalInventory: finalInventoryAvailable, kills: killsAvailable };
  const winner = selected.teams.map((team) => typeof team === "string" ? { id: team } : team)
    .find((team) => String(team.id) === String(selected.winnerTeamId));
  const winnerSide = winner?.side ?? game.sides?.[String(selected.winnerTeamId)] ?? null;
  const loserTeamId = selected.teams.map((team) => String(typeof team === "string" ? team : team.id))
    .find((teamId) => teamId !== String(selected.winnerTeamId)) ?? null;
  const gameplayEscort = observedEscort({ ...game, picks: game.picks ?? [] }, championRoles);
  const whatIf = analyzeWhatIf(game, championRoles, profilesByTeam);
  if (!killsAvailable) {
    return {
      ...selected,
      winnerSide,
      loserTeamId,
      mistakes: [],
      winCauses: [],
      recommendImprovements: [],
      dataAvailability,
      skippedRules: [],
      fallbackLog,
      whatIf,
      gameplayEscort,
    };
  }
  const skippedRules = [];
  const mistakes = buildMistakes({ ...game, teams: selected.teams, structures }, kills, positions, objectives, roles, fallbackLog, skippedRules);
  const winCauses = buildWinCauses({ ...game, ...selected }, kills, roles, objectives);
  return {
    ...selected,
    winnerSide,
    loserTeamId,
    mistakes,
    winCauses,
    recommendImprovements: mistakes.map((mistake) => mistake.remediation),
    dataAvailability,
    skippedRules,
    fallbackLog,
    whatIf,
    gameplayEscort,
    evidence: { deduplicatedKillCount: kills.length, rawKillCount: Array.isArray(game.kills) ? game.kills.length : timeline.filter((event) => /killed-player|multikilled-player/i.test(event.type)).length },
  };
}

export function analyzeSeries(profile, championRoles) {
  const games = profile?.games ?? [];
  const analyses = games.map((game) => analyzeGame(game, championRoles));
  return {
    games: analyses,
    excludedInvalid: games.filter((game) => game.sessionValid === false).length,
    skippedUnfinished: games.filter((game) => game.finished === false).length,
    fallbackLog: [...new Set(analyses.flatMap((analysis) => analysis.fallbackLog ?? []))],
  };
}