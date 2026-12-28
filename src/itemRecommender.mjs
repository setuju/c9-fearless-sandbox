import { getExclusiveGroup } from "./items.mjs";

export const COUNTER_ITEM_MAP = Object.freeze({
  HEAVY_HEAL: Object.freeze({
    AD: Object.freeze(["3033", "3071"]),
    AP: Object.freeze(["3165", "3916"]),
    TANK: Object.freeze(["3075"]),
  }),
  HEAVY_SHIELD: Object.freeze({
    GENERIC: Object.freeze(["6695"]),
  }),
  HEAVY_CC: Object.freeze({
    GENERIC: Object.freeze(["3111", "3139"]),
    TANK: Object.freeze([]),
  }),
  ARMOR_STACK: Object.freeze({
    AD: Object.freeze(["3036", "3033"]),
    AP: Object.freeze(["3135", "4645"]),
  }),
  MR_STACK: Object.freeze({
    AP: Object.freeze(["3135", "4628"]),
    AD: Object.freeze(["3035", "3033"]),
  }),
  HIGH_BURST: Object.freeze({
    GENERIC: Object.freeze(["3157", "3026"]),
    TANK: Object.freeze(["3110"]),
  }),
});

function normalizedName(name) {
  const normalized = String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
  return normalized === "mundo" ? "drmundo" : normalized;
}

function championEntry(championCatalog, name) {
  const key = normalizedName(name);
  return Object.entries(championCatalog ?? {})
    .find(([champion]) => normalizedName(champion) === key)?.[1] ?? {};
}

function itemFor(itemCatalog, itemId) {
  return itemCatalog?.[String(itemId)] ?? null;
}

function itemRecommendation(item, reason, reasonDetails, counters = undefined) {
  return {
    id: item.id,
    name: item.name,
    iconUrl: item.iconUrl,
    reason,
    reasonDetails,
    ...(counters ? { counters } : {}),
  };
}

function allowedForRole(item, role) {
  if (item.tacticalTags?.is_support_item && role !== "SUPPORT") return false;
  if (item.tacticalTags?.is_jungle_item && role !== "JUNGLE") return false;
  return true;
}

function hasTag(item, ...candidates) {
  const tags = new Set((item.tags ?? []).map((tag) => String(tag).toLocaleLowerCase("en-US")));
  return candidates.some((candidate) => tags.has(candidate.toLocaleLowerCase("en-US")));
}

function heuristicScore(item, profile) {
  const tags = new Set((item.tags ?? []).map((tag) => String(tag).toLocaleLowerCase("en-US")));
  const stats = item.stats ?? {};
  let score = 0;
  const addIf = (condition, points) => { if (condition) score += points; };

  if (profile.attackStyle === "SPELL_WEAVER" && ["AP", "HYBRID"].includes(profile.damageType)) {
    addIf(tags.has("abilityhaste") || Number(stats.AbilityHaste ?? 0) > 0, 3);
    addIf(item.tacticalTags?.is_magic_pen || tags.has("magicpenetration"), 3);
    addIf(tags.has("mana") || Number(stats.FlatMPPoolMod ?? 0) > 0, 2);
    addIf(tags.has("spelldamage") || Number(stats.FlatMagicDamageMod ?? 0) > 0, 1);
  }
  if (["AUTO_ATTACK", "SUSTAINED_DPS"].includes(profile.attackStyle) && profile.damageType !== "AP") {
    addIf(tags.has("attackspeed") || Number(stats.PercentAttackSpeedMod ?? 0) > 0, 3);
    addIf(item.tacticalTags?.is_crit || tags.has("criticalstrike"), 2);
    addIf(tags.has("lifesteal"), 2);
    addIf(Number(stats.FlatPhysicalDamageMod ?? 0) > 0, 1);
  }
  if (["AUTO_ATTACK", "SUSTAINED_DPS"].includes(profile.attackStyle) && profile.damageType === "AP") {
    addIf(tags.has("attackspeed") || Number(stats.PercentAttackSpeedMod ?? 0) > 0, 3);
    addIf(tags.has("spelldamage") || Number(stats.FlatMagicDamageMod ?? 0) > 0, 2);
    addIf(item.tacticalTags?.is_magic_pen || tags.has("magicpenetration"), 2);
    addIf(tags.has("abilityhaste"), 1);
  }
  if (profile.attackStyle === "FRONTLINE") {
    addIf(item.tacticalTags?.gives_armor || tags.has("armor"), 3);
    addIf(item.tacticalTags?.gives_mr || tags.has("spellblock"), 3);
    addIf(tags.has("health") || Number(stats.FlatHPPoolMod ?? 0) > 0, 2);
  }
  if (profile.attackStyle === "BURST" && profile.damageType === "AP") {
    addIf(item.tacticalTags?.is_magic_pen || tags.has("magicpenetration"), 3);
    addIf(Number(stats.FlatMagicDamageMod ?? 0) > 0, 2);
    addIf(tags.has("abilityhaste"), 1);
  }
  if (profile.attackStyle === "BURST" && ["AD", "HYBRID"].includes(profile.damageType)) {
    addIf(Number(stats.FlatPhysicalDamageMod ?? 0) > 0 || tags.has("physicaldamage"), 3);
    addIf(tags.has("armorpenetration") || item.tacticalTags?.is_armor_pen, 3);
    addIf(tags.has("abilityhaste") || Number(stats.AbilityHaste ?? 0) > 0, 1);
    addIf(tags.has("lifesteal"), 1);
  }
  if (profile.attackStyle === "ENCHANTER") {
    addIf(item.tacticalTags?.is_support_item || hasTag(item, "Aura", "Heal"), 3);
    addIf(tags.has("abilityhaste"), 2);
    addIf(tags.has("health"), 1);
  }
  if (profile.damageType === "AD" && profile.attackStyle === "SPELL_WEAVER") {
    addIf(Number(stats.FlatPhysicalDamageMod ?? 0) > 0, 3);
    addIf(tags.has("armorpenetration"), 2);
    addIf(tags.has("abilityhaste"), 1);
  }
  if (score === 0 && profile.damageType === "AP") {
    addIf(tags.has("spelldamage") || Number(stats.FlatMagicDamageMod ?? 0) > 0, 2);
    addIf(item.tacticalTags?.is_magic_pen || tags.has("magicpenetration"), 1);
    addIf(tags.has("abilityhaste"), 1);
  }
  if (score === 0 && ["AD", "HYBRID"].includes(profile.damageType)) {
    addIf(Number(stats.FlatPhysicalDamageMod ?? 0) > 0 || tags.has("physicaldamage"), 2);
    addIf(tags.has("attackspeed") || Number(stats.PercentAttackSpeedMod ?? 0) > 0, 1);
  }

  return score;
}

function getHeuristicCoreItems(profile, role, itemCatalog) {
  return Object.values(itemCatalog ?? {})
    .filter((item) => ["LEGENDARY", "BOOTS"].includes(item.category))
    .filter((item) => allowedForRole(item, role))
    .map((item) => ({ item, score: heuristicScore(item, profile) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score
      || (right.item.gold?.total ?? 0) - (left.item.gold?.total ?? 0)
      || left.item.name.localeCompare(right.item.name, "en-US"))
    .slice(0, 3)
    .map(({ item }) => item);
}

function coreCandidates(champion, riotRecommendedItems, role, itemCatalog) {
  const configuredIds = champion.recommendedCoreItems?.length
    ? champion.recommendedCoreItems
    : riotRecommendedItems;
  if (configuredIds?.length) {
    const items = configuredIds.map((id) => itemFor(itemCatalog, id)).filter(Boolean);
    if (items.length) return { items: items.slice(0, 3), reason: "Riot recommended" };
  }
  return {
    items: getHeuristicCoreItems(champion, role, itemCatalog),
    reason: "Archetype heuristic",
  };
}

function selectCore(champion, role, itemCatalog, currentInventory, riotRecommendedItems) {
  const candidates = coreCandidates(champion, riotRecommendedItems, role, itemCatalog);
  const owned = new Set((currentInventory ?? []).map(String));
  const ordered = candidates.items.map((item) => ({
    item,
    ownsComponent: (item.from ?? []).some((id) => owned.has(String(id))),
  })).sort((left, right) => Number(right.ownsComponent) - Number(left.ownsComponent));

  const coreItems = [];
  const excludedByGroup = [];
  const usedIds = new Set();
  const usedGroups = [];
  for (const { item, ownsComponent } of ordered) {
    if (!allowedForRole(item, role) || usedIds.has(item.id)) continue;
    const group = getExclusiveGroup(item.id);
    if (group && usedGroups.some((usedGroup) => usedGroup.some((id) => group.includes(id)))) {
      excludedByGroup.push(item.id);
      continue;
    }
    if (group) usedGroups.push(group);
    usedIds.add(item.id);
    const reasonDetails = `${candidates.reason === "Riot recommended" ? "Riot recommended build" : `${champion.attackStyle ?? "Archetype"}/${champion.damageType ?? "damage-type"} item-tag fit`}${ownsComponent ? " · owns component" : ""}`;
    coreItems.push(itemRecommendation(item, candidates.reason, reasonDetails));
    if (coreItems.length === 3) break;
  }
  return { coreItems, excludedByGroup, usedIds, usedGroups };
}

function counterCandidates(threatTags, profile, role, itemCatalog) {
  const candidates = [];
  const damageKeys = profile.damageType === "HYBRID" ? ["AD", "AP"] : [profile.damageType];
  for (const threat of threatTags ?? []) {
    const mapping = COUNTER_ITEM_MAP[threat];
    if (!mapping) continue;
    const ids = new Set([
      ...damageKeys.flatMap((key) => mapping[key] ?? []),
      ...(mapping.GENERIC ?? []),
      ...((profile.archetypes ?? []).includes("TANK") ? mapping.TANK ?? [] : []),
    ]);
    for (const id of ids) {
      const item = itemFor(itemCatalog, id);
      if (!item || !allowedForRole(item, role)) continue;
      if (item.tacticalTags?.is_anti_heal && threat !== "HEAVY_HEAL") continue;
      if (item.tacticalTags?.is_anti_shield && threat !== "HEAVY_SHIELD") continue;
      if (threat === "HEAVY_HEAL" && !item.tacticalTags?.is_anti_heal) continue;
      if (threat === "HEAVY_SHIELD" && !item.tacticalTags?.is_anti_shield) continue;
      const existing = candidates.find((candidate) => candidate.item.id === item.id);
      if (existing) existing.threats.push(threat);
      else candidates.push({ item, threats: [threat] });
    }
  }
  return candidates;
}

function selectCounterItems(opponents, champion, role, itemCatalog, coreState) {
  const threatTags = [...new Set(opponents.flatMap((opponent) => opponent.threatTags ?? []))];
  if (threatTags.length === 0) return { items: [], excludedByGroup: [] };
  const candidates = counterCandidates(threatTags, champion, role, itemCatalog);
  const selected = [];
  const excludedByGroup = [];
  const usedGroups = [...coreState.usedGroups];

  for (const { item, threats } of candidates) {
    if (coreState.usedIds.has(item.id) || selected.some((entry) => entry.id === item.id)) continue;
    const group = getExclusiveGroup(item.id);
    if (group && usedGroups.some((usedGroup) => usedGroup.some((id) => group.includes(id)))) {
      excludedByGroup.push(item.id);
      continue;
    }
    if (group) usedGroups.push(group);
    selected.push(itemRecommendation(
      item,
      `Counters ${threats.join(", ")}`,
      `Curated threat-tag mapping: ${threats.join(", ")}`,
      threats.join(", "),
    ));
    if (selected.length === 2) break;
  }

  return { items: selected, excludedByGroup };
}

function hasArchetype(championCatalog, name, archetype) {
  return (championEntry(championCatalog, name).archetypes ?? []).includes(archetype);
}

function chooseSynergyIds({ champion, role, allyChampions, championCatalog }) {
  const allies = allyChampions ?? [];
  const engageCount = allies.filter((name) => hasArchetype(championCatalog, name, "ENGAGE")).length;
  const tankCount = allies.filter((name) => hasArchetype(championCatalog, name, "TANK")).length;
  const apCount = allies.filter((name) => championEntry(championCatalog, name).damageType === "AP").length;
  const adCount = allies.filter((name) => championEntry(championCatalog, name).damageType === "AD").length;
  const hasFrontline = allies.some((name) => (championEntry(championCatalog, name).archetypes ?? [])
    .some((tag) => ["TANK", "FRONTLINE", "BRUISER"].includes(tag)));
  const profileIsTank = (champion.archetypes ?? []).includes("TANK");
  const profileIsBruiser = (champion.archetypes ?? []).includes("BRUISER");

  const candidates = [];
  if (role === "SUPPORT" && engageCount >= 2) {
    candidates.push(["3190", "Locket supports an engage-heavy ally composition."], ["3107", "Redemption supports an engage-heavy ally composition."]);
  }
  if (profileIsTank && tankCount >= 2) candidates.push(["3001", "Team composition includes at least two tank allies."]);
  if (role === "SUPPORT" && tankCount >= 2) candidates.push(["3109", "Knight's Vow supports a composition with at least two tank allies."]);
  if (champion.damageType === "AP" && apCount >= 2) candidates.push(["3135", "The team has at least two AP allies; Void Staff supports magic penetration."]);
  if (profileIsBruiser && adCount >= 2) candidates.push(["3071", "The team has at least two AD allies; Black Cleaver supports the bruiser role."]);
  if (role === "SUPPORT" && !hasFrontline) candidates.push(["3222", "Support utility selected because visible allies have no frontline role."]);
  return candidates;
}

function selectTeamSynergy({ champion, role, allyChampions, championCatalog, itemCatalog, coreState, counterItems }) {
  const usedIds = new Set([
    ...coreState.usedIds,
    ...counterItems.map((item) => item.id),
  ]);
  const usedGroups = [...coreState.usedGroups];
  for (const item of counterItems) {
    const group = getExclusiveGroup(item.id);
    if (group) usedGroups.push(group);
  }

  const excludedByGroup = [];
  for (const [id, reason] of chooseSynergyIds({ champion, role, allyChampions, championCatalog })) {
    const item = itemFor(itemCatalog, id);
    if (!item || !allowedForRole(item, role) || usedIds.has(item.id)) continue;
    const group = getExclusiveGroup(item.id);
    if (group && usedGroups.some((usedGroup) => usedGroup.some((groupId) => group.includes(groupId)))) {
      excludedByGroup.push(item.id);
      continue;
    }
    return {
      items: [itemRecommendation(item, "Team composition heuristic", reason)],
      excludedByGroup,
    };
  }
  return { items: [], excludedByGroup };
}

export function recommendItemsForChampion({
  championName,
  role,
  laneOpponentName = null,
  allyChampions = [],
  enemyChampions = [],
  currentInventory = [],
  championCatalog = {},
  itemCatalog = {},
  riotRecommendedItems = [],
}) {
  const champion = championEntry(championCatalog, championName);
  const coreState = selectCore(champion, role, itemCatalog, currentInventory, riotRecommendedItems);
  const opponentNames = [...new Set([laneOpponentName, ...enemyChampions].filter(Boolean))];
  const opponents = opponentNames.map((name) => championEntry(championCatalog, name));
  const counters = selectCounterItems(opponents, champion, role, itemCatalog, coreState);
  const synergy = selectTeamSynergy({
    champion,
    role,
    allyChampions,
    championCatalog,
    itemCatalog,
    coreState,
    counterItems: counters.items,
  });

  const excludedByGroup = [...new Set([
    ...coreState.excludedByGroup,
    ...counters.excludedByGroup,
    ...synergy.excludedByGroup,
  ])];
  const notes = [];
  notes.push(coreState.coreItems[0]?.reason === "Riot recommended"
    ? `Core items use Riot's recommended build for ${role} ${championName}.`
    : `Core items use the approved ${champion.attackStyle ?? "archetype"} item-tag heuristic for ${role} ${championName}.`);
  notes.push("Counter items use curated threat tags; team synergy uses visible draft composition.");
  notes.push("Item win rates and player-level purchase patterns are not available from this fixture.");
  if (!laneOpponentName) notes.push("Lane counter context is unavailable until a same-role opponent pick is revealed.");
  if (excludedByGroup.length) notes.push(`Exclusive-item alternatives omitted: ${excludedByGroup.join(", ")}.`);

  return {
    champion: championName,
    role,
    coreItems: coreState.coreItems,
    counterItems: counters.items,
    teamSynergyItems: synergy.items,
    excludedByGroup,
    notes,
    itemCatalogAvailable: Object.keys(itemCatalog ?? {}).length > 0,
    dataLimitations: {
      historicalItemWinRates: "not available from this fixture",
      playerPurchasePatterns: "not available from this fixture",
    },
  };
}