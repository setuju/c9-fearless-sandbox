const DATA_DRAGON_ROOT = "https://ddragon.leagueoflegends.com";
export const FALLBACK_DATA_DRAGON_VERSION = "16.23.1";
const DESCRIPTION_SPAN_CLASSES = Object.freeze({ attention: "item-attention", stats: "item-stats" });
const BOOT_IDS = new Set(["1001", "3006", "3009", "3020", "3047", "3111", "3158", "3170", "3174", "3199"]);
const TRINKET_IDS = new Set(["3340", "3363", "3364", "3365"]);
export const TRINKET_ITEMS = Object.freeze({
  "3340": Object.freeze({ name: "Stealth Ward", image: "3340.png" }),
  "3364": Object.freeze({ name: "Oracle Lens", image: "3364.png" }),
  "3363": Object.freeze({ name: "Farsight Alteration", image: "3363.png" }),
});
const CONSUMABLE_IDS = new Set(["2003", "2031", "2033", "2049", "2055", "2138", "2139", "2140"]);
const STARTER_BLOCK_TYPES = new Set(["starting", "consumable"]);
const SUPPORT_ITEM_IDS = new Set(["3107", "3109", "3190", "3222"]);

export const EXCLUSIVE_GROUPS = Object.freeze([
  Object.freeze(["3036", "3033", "3035", "3094", "6676"]),
  Object.freeze(["3026", "3153", "6672", "6673", "6675"]),
  Object.freeze(["3006", "3009", "3020", "3047", "3111", "3158", "3170", "3174", "3199"]),
  Object.freeze(["3102", "3211"]),
  Object.freeze(["3020", "3047"]),
]);

export const ITEM_DATA_LIMITATIONS = Object.freeze({
  historicalItemWinRates: "not available from this fixture",
  playerPurchasePatterns: "not available from this fixture",
});

let versionPromise = null;
let itemPromise = null;
let championFullPromise = null;
let itemDataPromise = null;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Data Dragon request failed (${response.status}): ${url}`);
  return response.json();
}

async function currentVersion() {
  if (!versionPromise) {
    versionPromise = fetchJson(`${DATA_DRAGON_ROOT}/api/versions.json`)
      .then((versions) => {
        const version = versions?.[0];
        if (typeof version !== "string" || !version) throw new Error("Data Dragon did not return a current version.");
        return version;
      })
      .catch(() => {
        versionPromise = null;
        return FALLBACK_DATA_DRAGON_VERSION;
      });
  }
  return versionPromise;
}

export function buildItemImageUrl(itemId, version = FALLBACK_DATA_DRAGON_VERSION) {
  return `${DATA_DRAGON_ROOT}/cdn/${version}/img/item/${itemId}.png`;
}

function escapeDescriptionText(text) {
  return text
    .replace(/&(?!(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);)/gi, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatItemDescription(htmlString) {
  const source = String(htmlString ?? "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const openSpans = [];
  let output = "";
  let lastIndex = 0;
  for (const match of source.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    output += escapeDescriptionText(source.slice(lastIndex, match.index));
    lastIndex = match.index + match[0].length;
    const closing = match[1] === "/";
    const tagName = match[2].toLowerCase();
    if (tagName === "br") {
      if (!closing) output += "<br>";
    } else if (Object.hasOwn(DESCRIPTION_SPAN_CLASSES, tagName)) {
      if (!closing) {
        openSpans.push(tagName);
        output += `<span class="${DESCRIPTION_SPAN_CLASSES[tagName]}">`;
      } else {
        const openIndex = openSpans.lastIndexOf(tagName);
        if (openIndex !== -1) {
          output += "</span>".repeat(openSpans.length - openIndex);
          openSpans.length = openIndex;
        }
      }
    }
  }
  output += escapeDescriptionText(source.slice(lastIndex)) + "</span>".repeat(openSpans.length);

  let previous;
  do {
    previous = output;
    output = output.replace(/<span class="item-(?:attention|stats)">\s*<\/span>/g, "");
  } while (output !== previous);
  return output.replace(/^(?:\s|<br>)+/, "").replace(/(?:\s|<br>)+$/, "");
}

function itemTacticalTags(id, source) {
  const description = String(source.description ?? "").toLocaleLowerCase("en-US");
  const tags = source.tags ?? [];
  const stats = source.stats ?? {};
  const antiShield = description.includes("shield") && description.includes("reduc");
  return {
    is_anti_heal: description.includes("grievous wounds") || description.includes("40% heal reduction"),
    is_anti_shield: antiShield,
    is_armor_pen: Number(stats.PercentArmorPenetration ?? 0) > 0 || description.includes("armor penetration"),
    is_magic_pen: Number(stats.PercentMagicPenetration ?? 0) > 0 || description.includes("magic penetration"),
    gives_tenacity: description.includes("tenacity"),
    gives_armor: Number(stats.FlatArmor ?? stats.Armor ?? 0) > 0,
    gives_mr: Number(stats.FlatSpellBlock ?? stats.SpellBlock ?? 0) > 0,
    is_lifeline: description.includes("lifeline"),
    is_last_whisper: ["3036", "3033", "3035", "3094", "6676"].includes(String(id))
      || description.includes("last whisper"),
    is_crit: Number(stats.FlatCritChanceMod ?? 0) > 0,
    is_on_hit: description.includes("on-hit"),
    is_ap_burst: (Number(stats.FlatMagicDamageMod ?? 0) > 60 && antiShield)
      || tags.some((tag) => String(tag).toLocaleLowerCase("en-US").includes("burst")),
    is_support_item: SUPPORT_ITEM_IDS.has(String(id))
      || tags.includes("Support")
      || (Number(source.gold?.total ?? 0) < 2500 && tags.includes("Aura"))
      || (tags.includes("GoldPer") && tags.includes("Lane")),
    is_jungle_item: tags.includes("Jungle") && !tags.includes("Lane") && !tags.includes("Consumable") && !CONSUMABLE_IDS.has(String(id)),
  };
}

function itemCategory(id, source, legendaryIds) {
  if (BOOT_IDS.has(id)) return "BOOTS";
  if (TRINKET_IDS.has(id)) return "TRINKET";
  if (CONSUMABLE_IDS.has(id) || (source.tags ?? []).includes("Consumable")) return "CONSUMABLE";
  if (legendaryIds.has(id) || (source.tags ?? []).includes("Legendary")) return "LEGENDARY";
  return "COMPONENT";
}

export function buildItemCatalog(source, version) {
  const data = source?.data ?? source;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Data Dragon item catalog is malformed.");
  }

  const legendaryIds = new Set();
  for (const [componentId, item] of Object.entries(data)) {
    const componentCost = Number(item.gold?.total ?? 0);
    for (const targetId of item.into ?? []) {
      const target = data[String(targetId)];
      if (target && Number(target.gold?.total ?? 0) >= 2500 && componentCost < Number(target.gold.total)) {
        legendaryIds.add(String(targetId));
      }
    }
    if (item.from?.length && Number(item.gold?.total ?? 0) >= 2500) legendaryIds.add(String(componentId));
  }

  const items = {};
  for (const [rawId, sourceItem] of Object.entries(data)) {
    const id = String(rawId);
    const gold = sourceItem.gold ?? {};
    const trinket = Object.hasOwn(TRINKET_ITEMS, id) ? TRINKET_ITEMS[id] : null;
    if (!trinket && (sourceItem.maps?.["11"] !== true || gold.purchasable !== true || Number(gold.total) <= 0)) continue;

    items[id] = {
      id,
      name: trinket?.name ?? String(sourceItem.name ?? ""),
      iconUrl: trinket ? `${DATA_DRAGON_ROOT}/cdn/${version}/img/item/${trinket.image}` : buildItemImageUrl(id, version),
      category: itemCategory(id, sourceItem, legendaryIds),
      gold: {
        total: Number(gold.total ?? 0),
        base: Number(gold.base ?? 0),
        purchasable: gold.purchasable === true,
      },
      tags: [...(sourceItem.tags ?? [])],
      tacticalTags: itemTacticalTags(id, sourceItem),
      stats: { ...(sourceItem.stats ?? {}) },
      from: (sourceItem.from ?? []).map(String),
      into: (sourceItem.into ?? []).map(String),
      plaintext: String(sourceItem.plaintext ?? ""),
      description: String(sourceItem.description ?? ""),
      descriptionHtml: formatItemDescription(sourceItem.description),
    };
  }

  return { version, items, itemCatalogAvailable: true };
}

export function getExclusiveGroup(itemId) {
  const id = String(itemId);
  return EXCLUSIVE_GROUPS.find((group) => group.includes(id)) ?? null;
}

async function loadItemSource() {
  const version = await currentVersion();

  if (!itemPromise) {
    itemPromise = fetchJson(`${DATA_DRAGON_ROOT}/cdn/${version}/data/en_US/item.json`)
      .catch(() => {
        itemPromise = null;
        return null;
      });
  }
  if (!championFullPromise) {
    championFullPromise = fetchJson(`${DATA_DRAGON_ROOT}/cdn/${version}/data/en_US/championFull.json`)
      .then((payload) => payload?.data ?? {})
      .catch(() => {
        championFullPromise = null;
        return {};
      });
  }

  const [itemSource, championFull] = await Promise.all([itemPromise, championFullPromise]);
  if (!itemSource) {
    return {
      version,
      items: {},
      itemCatalogAvailable: false,
      championFullAvailable: Object.keys(championFull).length > 0,
      championFull,
    };
  }

  try {
    return {
      ...buildItemCatalog(itemSource, version),
      championFullAvailable: Object.keys(championFull).length > 0,
      championFull,
    };
  } catch (error) {
    return {
      version,
      items: {},
      itemCatalogAvailable: false,
      championFullAvailable: Object.keys(championFull).length > 0,
      championFull,
      error: error.message,
    };
  }
}

export async function getItemData() {
  if (!itemDataPromise) {
    itemDataPromise = loadItemSource().then((data) => {
      if (!data.itemCatalogAvailable || !data.championFullAvailable) itemDataPromise = null;
      return data;
    });
  }
  return itemDataPromise;
}

export function recommendedBlockItemIds(champion) {
  const firstBuild = champion?.recommended?.[0];
  const block = (firstBuild?.blocks ?? []).find((candidate) => !STARTER_BLOCK_TYPES.has(candidate.type));
  return (block?.items ?? [])
    .map((item) => String(item.id))
    .filter((id) => id && !CONSUMABLE_IDS.has(id) && !TRINKET_IDS.has(id));
}

export async function getChampionRecommendedItemIds(championName) {
  const { championFull } = await getItemData();
  const normalized = normalizeChampionName(championName);
  const champion = Object.values(championFull).find((entry) => (
    normalizeChampionName(entry.id) === normalized || normalizeChampionName(entry.name) === normalized
  ));
  return recommendedBlockItemIds(champion);
}

export async function refreshItems() {
  versionPromise = null;
  itemPromise = null;
  championFullPromise = null;
  itemDataPromise = null;
  return getItemData();
}

export async function refreshChampionFull() {
  championFullPromise = null;
  itemDataPromise = null;
  return getItemData();
}

function normalizeChampionName(name) {
  const normalized = String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
  return normalized === "mundo" ? "drmundo" : normalized;
}