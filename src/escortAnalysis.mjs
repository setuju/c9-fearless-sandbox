import { recommendItemsForChampion } from "./itemRecommender.mjs";

function normalizeName(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function roleMap(championCatalog) {
  return championCatalog?.champions ?? championCatalog ?? {};
}

function roleForPick(pick, championCatalog) {
  if (pick?.role) return String(pick.role).toLocaleUpperCase("en-US");
  const map = roleMap(championCatalog);
  const name = normalizeName(pick?.character ?? pick?.champion);
  const entry = Object.entries(map).find(([key]) => normalizeName(key) === name)?.[1];
  const roles = Array.isArray(entry?.roles) ? entry.roles : [];
  return roles.length === 1 ? String(roles[0]).toLocaleUpperCase("en-US") : null;
}

function routeForPosition(track) {
  if (track.x >= 4000 && track.x <= 8000 && track.y >= 7000 && track.y <= 12000) return "MidFirst";
  if (track.x <= 4000) return "TopFirst";
  return null;
}

function fallbackResult(comp, fallbackEscort, sampleSize, fallbackReason) {
  const fallbackText = String(fallbackEscort?.recommendation ?? "").toLocaleLowerCase("en-US");
  const recommendation = fallbackText.includes("top") ? "TopFirst" : "MidFirst";
  const rationale = fallbackEscort?.rationale
    ?? `Draft-only fallback recommends ${recommendation === "MidFirst" ? "mid first" : "top lane"}; historical support-position evidence is insufficient.`;
  return {
    ...(fallbackEscort ?? {}),
    recommendation,
    sampleSize,
    winRateWhenMidFirst: null,
    winRateWhenTopFirst: null,
    source: "heuristic",
    ...(fallbackReason ? { fallbackReason } : {}),
    rationale,
    stateBoundary: fallbackEscort?.stateBoundary
      ?? "The fallback is based on the draft only; live wave, vision, health, cooldown, objective, and respawn state are unavailable.",
  };
}

function emptyItemBuild(note, champion = null) {
  return { champion, coreItems: [], counterItems: [], teamSynergyItems: [], note };
}

function representativeSupportMatch(matches) {
  const grouped = new Map();
  for (const match of matches) {
    const champion = String(match.supportPick?.character ?? match.supportPick?.champion ?? "");
    const key = normalizeName(champion);
    if (!key) continue;
    const group = grouped.get(key) ?? { champion, matches: [] };
    group.matches.push(match);
    grouped.set(key, group);
  }
  return [...grouped.values()].sort((left, right) => right.matches.length - left.matches.length
    || left.champion.localeCompare(right.champion, "en-US"))[0]?.matches[0] ?? null;
}

function itemBuildForEscort(matches, direction, championCatalog, itemCatalog, itemCatalogAvailable) {
  const match = representativeSupportMatch(matches);
  const supportChampion = match?.supportPick?.character ?? match?.supportPick?.champion ?? null;
  if (!itemCatalogAvailable) {
    return emptyItemBuild("Item catalog unavailable; no item recommendation can be computed.", supportChampion);
  }
  if (!match || !supportChampion) {
    return emptyItemBuild(`No ${direction}-first positional sample is available for a representative support build.`);
  }
  const picks = match.game.picks ?? [];
  const supportTeamId = String(match.supportPick.teamId ?? match.teamId);
  const allies = picks.filter((pick) => String(pick.teamId) === supportTeamId
    && normalizeName(pick.character ?? pick.champion) !== normalizeName(supportChampion))
    .map((pick) => pick.character ?? pick.champion).filter(Boolean);
  const enemies = picks.filter((pick) => String(pick.teamId) !== supportTeamId);
  const opposingSupport = enemies.find((pick) => roleForPick(pick, championCatalog) === "SUPPORT");
  const recommendation = recommendItemsForChampion({
    championName: supportChampion,
    role: "SUPPORT",
    laneOpponentName: opposingSupport?.character ?? opposingSupport?.champion ?? null,
    allyChampions: allies,
    enemyChampions: enemies.map((pick) => pick.character ?? pick.champion).filter(Boolean),
    championCatalog: roleMap(championCatalog),
    itemCatalog,
  });
  const compact = (items) => (items ?? []).map(({ id, name }) => ({ id: String(id), name }));
  return {
    champion: supportChampion,
    coreItems: compact(recommendation.coreItems),
    counterItems: compact(recommendation.counterItems),
    teamSynergyItems: compact(recommendation.teamSynergyItems),
    note: `Heuristic ${direction}-first item context for the most frequent support pick; these are recommendations, not observed purchase history.`,
  };
}

function buildItemSupport(midMatches, topMatches, championCatalog, itemCatalog) {
  const catalog = itemCatalog?.items ?? itemCatalog ?? {};
  const itemCatalogAvailable = itemCatalog?.itemCatalogAvailable !== false
    && catalog && typeof catalog === "object" && Object.keys(catalog).length > 0;
  const itemAvailabilityWarning = itemCatalogAvailable ? null : "item catalog unavailable";
  return {
    source: itemCatalogAvailable ? "heuristic" : "unavailable",
    midFirst: itemBuildForEscort(midMatches, "mid-first", championCatalog, catalog, itemCatalogAvailable),
    topFirst: itemBuildForEscort(topMatches, "top-first", championCatalog, catalog, itemCatalogAvailable),
    itemAvailabilityWarning,
  };
}

function gameTeamPicks(game) {
  const grouped = new Map();
  for (const pick of game.picks ?? []) {
    const teamId = String(pick.teamId ?? "");
    if (!teamId) continue;
    const teamPicks = grouped.get(teamId) ?? [];
    teamPicks.push(pick);
    grouped.set(teamId, teamPicks);
  }
  return grouped;
}

function matchingTeam(comp, game, profileTeamId, championCatalog) {
  const requested = (comp ?? []).map((pick) => normalizeName(pick?.character ?? pick?.champion)).filter(Boolean);
  if (requested.length < 4) return null;
  for (const [teamId, picks] of gameTeamPicks(game)) {
    if (profileTeamId && teamId !== profileTeamId) continue;
    const observed = new Set(picks.map((pick) => normalizeName(pick.character)));
    const overlap = requested.filter((name) => observed.has(name)).length;
    if (overlap < 4) continue;
    const supportPick = picks.find((pick) => roleForPick(pick, championCatalog) === "SUPPORT");
    if (supportPick?.playerId) return { teamId, supportPick };
  }
  return null;
}

function firstRoamDestination(game, playerId) {
  const tracks = (game.positionTracks ?? [])
    .filter((track) => String(track.playerId) === String(playerId)
      && Number.isFinite(Number(track.timeSec)) && Number(track.timeSec) <= 8 * 60)
    .sort((left, right) => Number(left.timeSec) - Number(right.timeSec));
  for (const track of tracks) {
    const route = routeForPosition({ x: Number(track.x), y: Number(track.y) });
    if (route) return route;
  }
  return null;
}

export function analyzeEscort(comp, opponentTeamId, enrichedFixture, fallbackEscort = null, championCatalog = {}, itemCatalog = {}) {
  const games = enrichedFixture?.profile?.games ?? enrichedFixture?.games ?? [];
  const profileTeamId = typeof opponentTeamId === "string"
    ? opponentTeamId
    : String(opponentTeamId?.teamId ?? "");
  const matches = [];
  let matchedWithoutPosition = 0;
  for (const game of games) {
    if (game.finished === false || game.sessionValid === false || !game.winnerTeamId) continue;
    const matched = matchingTeam(comp, game, profileTeamId, championCatalog);
    if (!matched) continue;
    if (!(game.positionTracks?.length)) {
      matchedWithoutPosition += 1;
      continue;
    }
    const destination = firstRoamDestination(game, matched.supportPick.playerId);
    if (!destination) continue;
    matches.push({
      destination,
      won: String(game.winnerTeamId) === matched.teamId,
      supportPick: matched.supportPick,
      teamId: matched.teamId,
      game,
    });
  }

  const midMatches = matches.filter((match) => match.destination === "MidFirst");
  const topMatches = matches.filter((match) => match.destination === "TopFirst");
  const sampleSize = matches.length;
  if (sampleSize < 5) {
    const fallback = fallbackResult(comp, fallbackEscort, sampleSize,
      sampleSize === 0 && matchedWithoutPosition > 0 ? "no_position_data" : "insufficient_sample");
    const catalog = itemCatalog?.items ?? itemCatalog ?? {};
    const itemCatalogAvailable = itemCatalog?.itemCatalogAvailable !== false
      && catalog && typeof catalog === "object" && Object.keys(catalog).length > 0;
    fallback.itemSupport = {
      source: "unavailable",
      midFirst: emptyItemBuild("Positional sample is too small to compare item context."),
      topFirst: emptyItemBuild("Positional sample is too small to compare item context."),
      itemAvailabilityWarning: itemCatalogAvailable ? null : "item catalog unavailable",
    };
    return fallback;
  }

  const midRate = midMatches.length
    ? midMatches.filter((match) => match.won).length / midMatches.length
    : null;
  const topRate = topMatches.length
    ? topMatches.filter((match) => match.won).length / topMatches.length
    : null;
  let recommendation;
  if (midRate === null) recommendation = "TopFirst";
  else if (topRate === null) recommendation = "MidFirst";
  else if (midRate === topRate) recommendation = midMatches.length >= topMatches.length ? "MidFirst" : "TopFirst";
  else recommendation = midRate > topRate ? "MidFirst" : "TopFirst";
  const itemSupport = buildItemSupport(midMatches, topMatches, championCatalog, itemCatalog);
  const itemSummary = (build) => !build.champion
    ? "no matched route sample"
    : build.coreItems.length
      ? build.coreItems.map((item) => item.name ?? item.id).join(", ")
      : "no core item recommendations returned";
  const itemPath = itemSupport.source === "heuristic"
    ? ` Item path: support's mid-first builds emphasise ${itemSummary(itemSupport.midFirst)}; top-first builds emphasise ${itemSummary(itemSupport.topFirst)}. These are current catalog recommendations, not historical purchases.`
    : " Item path is unavailable because the item catalog is unavailable.";
  return {
    recommendation,
    sampleSize,
    winRateWhenMidFirst: midRate,
    winRateWhenTopFirst: topRate,
    source: "empirical",
    rationale: `Observed first support-lane destination in ${sampleSize} draft-matched valid GRID games; Mid-first ${midMatches.length ? `${(midRate * 100).toFixed(0)}% (${midMatches.length} games)` : "has no classified samples"}, Top-first ${topMatches.length ? `${(topRate * 100).toFixed(0)}% (${topMatches.length} games)` : "has no classified samples"}. This is descriptive association, not a causal recommendation.${itemPath}`,
    itemSupport,
    stateBoundary: "Historical support positions are observed telemetry; current wave, vision, health, cooldowns, and objective state are not available.",
  };
}