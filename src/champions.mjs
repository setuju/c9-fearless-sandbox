const DATA_DRAGON_ROOT = "https://ddragon.leagueoflegends.com";
const ALIAS_MAP = {
  wukong: "MonkeyKing",
  nunuwillump: "Nunu",
  reksai: "RekSai",
  ksante: "KSante",
  kaisa: "Kaisa",
  chogath: "Chogath",
  kogmaw: "KogMaw",
  velkoz: "Velkoz",
  belveth: "Belveth",
  leesin: "LeeSin",
  drmundo: "DrMundo",
  aureliansol: "AurelionSol",
  jarvaniv: "JarvanIV",
  missfortune: "MissFortune",
  mountaingiant: "Mountaingiant",
  tahmkench: "TahmKench",
  twistedfate: "TwistedFate",
  xinzhao: "XinZhao",
};

let catalogPromise = null;
const detailPromises = new Map();
const warnedNames = new Set();

function normalizeName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

export function findChampionEntry(entries, name) {
  if (!entries || typeof entries !== "object") return null;
  if (Object.hasOwn(entries, name)) return entries[name];
  const key = normalizeName(name);
  if (!key) return null;
  const match = Object.keys(entries).find((candidate) => normalizeName(candidate) === key);
  return match === undefined ? null : entries[match];
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Data Dragon request failed (${response.status}): ${url}`);
  return response.json();
}

async function loadCatalog() {
  const versions = await fetchJson(`${DATA_DRAGON_ROOT}/api/versions.json`);
  const version = versions?.[0];
  if (typeof version !== "string" || !version) {
    throw new Error("Data Dragon did not return a current version.");
  }

  const payload = await fetchJson(`${DATA_DRAGON_ROOT}/cdn/${version}/data/en_US/champion.json`);
  const source = payload?.data;
  if (!source || typeof source !== "object") {
    throw new Error("Data Dragon champion catalog is malformed.");
  }

  const champions = {};
  const normalizedToKey = new Map();
  for (const [key, champion] of Object.entries(source)) {
    if (!champion?.name || champion.id !== key) continue;
    const asset = {
      displayName: champion.name,
      ddragonKey: key,
      tags: [...(champion.tags ?? [])],
      info: { ...(champion.info ?? {}) },
      squareIconUrl: `${DATA_DRAGON_ROOT}/cdn/${version}/img/champion/${key}.png`,
      loadingUrl: `${DATA_DRAGON_ROOT}/cdn/img/champion/loading/${key}_0.jpg`,
      splashUrl: `${DATA_DRAGON_ROOT}/cdn/img/champion/splash/${key}_0.jpg`,
    };
    champions[key] = asset;
    normalizedToKey.set(normalizeName(key), key);
    normalizedToKey.set(normalizeName(champion.name), key);
  }

  return { version, champions, normalizedToKey };
}

async function getCatalog() {
  if (!catalogPromise) {
    catalogPromise = loadCatalog().catch((error) => {
      catalogPromise = null;
      throw error;
    });
  }
  return catalogPromise;
}

export async function refreshCatalog() {
  catalogPromise = null;
  detailPromises.clear();
  warnedNames.clear();
  return getCatalog();
}

async function resolveKey(name, catalog) {
  const normalized = normalizeName(name);
  const alias = ALIAS_MAP[normalized];
  if (alias && catalog.champions[alias]) return alias;
  return catalog.normalizedToKey.get(normalized) ?? null;
}

export async function getChampionAsset(name) {
  const catalog = await getCatalog();
  const key = await resolveKey(name, catalog);
  return key ? { ...catalog.champions[key] } : null;
}

function roleEntriesByKey(championRoles, catalog) {
  const entries = new Map();
  for (const [name, entry] of Object.entries(championRoles)) {
    const key = ALIAS_MAP[normalizeName(name)] ?? catalog.normalizedToKey.get(normalizeName(name));
    if (key && catalog.champions[key]) entries.set(key, entry);
  }
  return entries;
}

function emptyProfileMetrics() {
  return {
    picks: 0,
    bans: 0,
    pickSeriesIds: new Set(),
    banSeriesIds: new Set(),
    firstPickCount: 0,
    roleDistribution: new Map(),
    patchDistribution: new Map(),
    synergy: new Map(),
    counters: new Map(),
  };
}

function incrementPair(map, key, value, won) {
  const item = map.get(key) ?? { champion: value, count: 0, wins: 0 };
  item.count += 1;
  if (won) item.wins += 1;
  map.set(key, item);
}

function buildProfileMetrics(profile, rolesByKey, catalog) {
  const metrics = new Map();
  const getMetrics = (key) => {
    if (!metrics.has(key)) metrics.set(key, emptyProfileMetrics());
    return metrics.get(key);
  };
  const resolveProfileKey = (name) => {
    const character = String(name ?? "").trim();
    const key = ALIAS_MAP[normalizeName(character)] ?? catalog.normalizedToKey.get(normalizeName(character)) ?? null;
    if (!key && character && !warnedNames.has(character)) {
      warnedNames.add(character);
      console.warn(`Data Dragon champion not found in profile fixture: ${character}`);
    }
    return key;
  };

  for (const action of profile?.draftActions ?? []) {
    const character = String(action.character ?? "").trim();
    const key = resolveProfileKey(character);
    if (!key) continue;
    const item = getMetrics(key);
    const seriesId = action.seriesId === undefined || action.seriesId === null ? null : String(action.seriesId);
    const type = String(action.type ?? "").toLowerCase();
    if (type === "pick") {
      item.picks += 1;
      if (seriesId) item.pickSeriesIds.add(seriesId);
      const roles = rolesByKey.get(key)?.roles ?? [];
      for (const role of roles) {
        item.roleDistribution.set(role, (item.roleDistribution.get(role) ?? 0) + 1 / roles.length);
      }
    } else if (type === "ban") {
      item.bans += 1;
      if (seriesId) item.banSeriesIds.add(seriesId);
    }
  }

  const games = Array.isArray(profile?.games) ? profile.games : [];
  for (const game of games) {
    const teamId = String(profile?.teamId ?? "");
    const profilePicks = (game.picks ?? [])
      .filter((pick) => String(pick.teamId) === teamId)
      .sort((left, right) => Number(left.slot) - Number(right.slot));
    const resolvedProfilePicks = profilePicks.map((pick) => ({
      key: resolveProfileKey(pick.character),
      displayName: String(pick.character),
    })).filter((pick) => pick.key);
    if (resolvedProfilePicks.length) {
      getMetrics(resolvedProfilePicks[0].key).firstPickCount += 1;
    }

    const gameWon = String(game.winnerTeamId ?? "") === teamId;
    const patch = String(game.patch ?? "").trim();
    for (const pick of profilePicks) {
      const key = resolveProfileKey(pick.character);
      if (!key || !patch) continue;
      const distribution = getMetrics(key).patchDistribution;
      distribution.set(patch, (distribution.get(patch) ?? 0) + 1);
    }
    for (let left = 0; left < resolvedProfilePicks.length; left += 1) {
      const champion = resolvedProfilePicks[left];
      for (let right = 0; right < resolvedProfilePicks.length; right += 1) {
        if (left === right) continue;
        incrementPair(
          getMetrics(champion.key).synergy,
          resolvedProfilePicks[right].key,
          resolvedProfilePicks[right].displayName,
          gameWon,
        );
      }
    }

    const enemyPicks = (game.picks ?? []).filter((pick) => String(pick.teamId) !== teamId);
    for (const profilePick of profilePicks) {
      const profileKey = resolveProfileKey(profilePick.character);
      if (!profileKey) continue;
      for (const enemyPick of enemyPicks) {
        const enemyKey = resolveProfileKey(enemyPick.character);
        if (!enemyKey) continue;
        incrementPair(
          getMetrics(profileKey).counters,
          enemyKey,
          String(enemyPick.character),
          gameWon,
        );
      }
    }
  }

  return { metrics, gameCount: games.length };
}

function mapTopPairs(pairs, counter = false) {
  return [...pairs.values()]
    .filter(({ count, wins }) => count >= 2 && (!counter || wins > 0))
    .map(({ champion, count, wins }) => ({
      champion,
      wins,
      sampleSize: count,
      togetherCount: count,
      againstCount: wins,
      meetingCount: count,
      winRate: count ? Number((wins / count).toFixed(4)) : null,
    }))
    .sort((left, right) => (counter ? right.againstCount - left.againstCount : right.togetherCount - left.togetherCount)
      || left.champion.localeCompare(right.champion, "en-US"))
    .slice(0, 3);
}

function profileForChampion(key, aggregates) {
  const item = aggregates.metrics.get(key) ?? emptyProfileMetrics();
  const profileSeriesCount = new Set([...item.pickSeriesIds, ...item.banSeriesIds]).size;
  const roleDistribution = Object.fromEntries([...item.roleDistribution.entries()]
    .sort(([left], [right]) => left.localeCompare(right, "en-US"))
    .map(([role, count]) => [role, Number(count.toFixed(2))]));
  return {
    pickCount: item.picks,
    banCount: item.bans,
    seriesCount: profileSeriesCount,
    firstPickRate: aggregates.gameCount
      ? Number((item.firstPickCount / aggregates.gameCount).toFixed(4))
      : null,
    firstPickCount: item.firstPickCount,
    firstPickGames: aggregates.gameCount,
    roleDistribution,
    patchDistribution: Object.fromEntries([...item.patchDistribution.entries()]
      .sort(([left], [right]) => left.localeCompare(right, "en-US"))),
    topSynergyPartners: mapTopPairs(item.synergy).map(({ champion, wins, sampleSize, togetherCount, winRate }) => ({
      champion,
      wins,
      sampleSize,
      togetherCount,
      winRate,
    })),
    topCounterPicks: mapTopPairs(item.counters, true).map(({ champion, wins, sampleSize, againstCount, meetingCount, winRate }) => ({
      champion,
      wins,
      sampleSize,
      againstCount,
      meetingCount,
      winRate,
    })),
  };
}

function profileSummaryFields(item) {
  const seriesCount = new Set([...item.pickSeriesIds, ...item.banSeriesIds]).size;
  return {
    profilePickCount: item.picks,
    profileBanCount: item.bans,
    profileSeriesCount: seriesCount,
    profilePickSeriesCount: item.pickSeriesIds.size,
    profileBanSeriesCount: item.banSeriesIds.size,
  };
}

export async function buildChampionCatalog(profile, championRoles = {}) {
  const catalog = await getCatalog();
  const rolesByKey = roleEntriesByKey(championRoles, catalog);
  const aggregates = buildProfileMetrics(profile, rolesByKey, catalog);
  const champions = Object.fromEntries(Object.entries(catalog.champions).map(([key, asset]) => {
    const roles = rolesByKey.get(key) ?? {};
    const item = aggregates.metrics.get(key) ?? emptyProfileMetrics();
    return [key, {
      ...asset,
      roles: [...(roles.roles ?? [])],
      archetypes: [...(roles.archetypes ?? [])],
      ...profileSummaryFields(item),
      profile: profileForChampion(key, aggregates),
    }];
  }));

  return { version: catalog.version, champions };
}

export async function buildSimulatorChampionCatalog(championRoles = {}) {
  const catalog = await getCatalog();
  const champions = Object.fromEntries(Object.entries(championRoles).flatMap(([name, roleData]) => {
    const key = ALIAS_MAP[normalizeName(name)] ?? catalog.normalizedToKey.get(normalizeName(name));
    const asset = key ? catalog.champions[key] : null;
    if (!asset) return [];
    return [[name, {
      ...asset,
      roles: [...(roleData.roles ?? [])],
      archetypes: [...(roleData.archetypes ?? [])],
      damageType: roleData.damageType ?? null,
      attackStyle: roleData.attackStyle ?? null,
      threatTags: [...(roleData.threatTags ?? [])],
      laneOpponentSoftCounters: [...(roleData.laneOpponentSoftCounters ?? [])],
      laneOpponentHardCounters: [...(roleData.laneOpponentHardCounters ?? [])],
      recommendedCoreItems: [...(roleData.recommendedCoreItems ?? [])],
    }]];
  }));
  return { version: catalog.version, champions };
}

async function loadChampionDetails(key, catalog) {
  if (!detailPromises.has(key)) {
    const promise = fetchJson(`${DATA_DRAGON_ROOT}/cdn/${catalog.version}/data/en_US/champion/${key}.json`)
      .then((payload) => {
        const champion = payload?.data?.[key];
        if (!champion) throw new Error(`Data Dragon detail is missing champion ${key}.`);
        const imageUrl = (image) => image?.full
          ? `${DATA_DRAGON_ROOT}/cdn/${catalog.version}/img/${image.group}/${image.full}`
          : null;
        const stats = { ...(champion.stats ?? {}) };
        if (Number.isFinite(champion.info?.difficulty)) stats.difficulty = champion.info.difficulty;
        return {
          title: champion.title ?? "",
          stats,
          tags: [...(champion.tags ?? [])],
          passive: champion.passive ? {
            name: champion.passive.name,
            description: champion.passive.description,
            iconUrl: champion.passive.image?.full
              ? `${DATA_DRAGON_ROOT}/cdn/${catalog.version}/img/passive/${champion.passive.image.full}`
              : null,
          } : null,
          abilities: (champion.spells ?? []).slice(0, 4).map((spell, index) => ({
            key: ["Q", "W", "E", "R"][index],
            name: spell.name,
            description: spell.description,
            cooldown: spell.cooldownBurn ?? spell.cooldown ?? null,
            cost: spell.costBurn ?? spell.cost ?? null,
            iconUrl: imageUrl(spell.image),
          })),
          allyTips: [...(champion.allytips ?? [])],
          enemyTips: [...(champion.enemytips ?? [])],
        };
      })
      .catch((error) => {
        detailPromises.delete(key);
        throw error;
      });
    detailPromises.set(key, promise);
  }
  return detailPromises.get(key);
}

export async function buildChampionDetail(name, profile, championRoles = {}) {
  const catalog = await getCatalog();
  const key = await resolveKey(name, catalog);
  if (!key) return null;

  const asset = catalog.champions[key];
  const rolesByKey = roleEntriesByKey(championRoles, catalog);
  const aggregates = buildProfileMetrics(profile, rolesByKey, catalog);
  const roleData = rolesByKey.get(key) ?? {};
  const item = aggregates.metrics.get(key) ?? emptyProfileMetrics();
  const details = await loadChampionDetails(key, catalog);
  return {
    version: catalog.version,
    champions: {
      [key]: {
        ...asset,
        ...details,
        roles: [...(roleData.roles ?? [])],
        archetypes: [...(roleData.archetypes ?? [])],
        ...profileSummaryFields(item),
        profile: profileForChampion(key, aggregates),
      },
    },
  };
}