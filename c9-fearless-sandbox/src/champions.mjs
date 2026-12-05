const DATA_DRAGON_ROOT = "https://ddragon.leagueoflegends.com";
const ALIAS_MAP = {
  wukong: "MonkeyKing",
  nunuwillump: "Nunu",
  reksai: "RekSai",
  ksante: "KSante",
  kaisa: "Kaisa",
  chogath: "Chogath",
  kogmaw: "KogMaw",
  velkoz: "VelKoz",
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
const warnedNames = new Set();

function normalizeName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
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

export async function buildChampionCatalog(profile, championRoles = {}) {
  const catalog = await getCatalog();
  const rolesByKey = new Map();
  for (const [name, entry] of Object.entries(championRoles)) {
    const key = await resolveKey(name, catalog);
    if (key) rolesByKey.set(key, entry);
  }

  const profileCounts = new Map();
  for (const action of profile?.draftActions ?? []) {
    const character = String(action.character ?? "").trim();
    const key = await resolveKey(character, catalog);
    if (!key) {
      if (character && !warnedNames.has(character)) {
        warnedNames.add(character);
        console.warn(`Data Dragon champion not found in profile fixture: ${character}`);
      }
      continue;
    }

    const counts = profileCounts.get(key) ?? {
      picks: 0,
      bans: 0,
      pickSeriesIds: new Set(),
      banSeriesIds: new Set(),
    };
    const seriesId = action.seriesId === undefined || action.seriesId === null ? null : String(action.seriesId);
    if (action.type === "pick") {
      counts.picks += 1;
      if (seriesId) counts.pickSeriesIds.add(seriesId);
    }
    if (action.type === "ban") {
      counts.bans += 1;
      if (seriesId) counts.banSeriesIds.add(seriesId);
    }
    profileCounts.set(key, counts);
  }

  const champions = Object.fromEntries(Object.entries(catalog.champions).map(([key, asset]) => {
    const roles = rolesByKey.get(key) ?? {};
    const counts = profileCounts.get(key) ?? {
      picks: 0,
      bans: 0,
      pickSeriesIds: new Set(),
      banSeriesIds: new Set(),
    };
    const seriesCount = new Set([...counts.pickSeriesIds, ...counts.banSeriesIds]).size;
    return [key, {
      ...asset,
      roles: [...(roles.roles ?? [])],
      archetypes: [...(roles.archetypes ?? [])],
      profilePickCount: counts.picks,
      profileBanCount: counts.bans,
      profileSeriesCount: seriesCount,
      profilePickSeriesCount: counts.pickSeriesIds.size,
      profileBanSeriesCount: counts.banSeriesIds.size,
    }];
  }));

  return { version: catalog.version, champions };
}