import { recommendItemsForChampion } from "./itemRecommender.mjs";

export const COUNTER_WEIGHTS = Object.freeze({
  TOP: Object.freeze({ laneCounter: 0.45, threatFit: 0.25, teamSynergy: 0.2, comfort: 0.1 }),
  MID: Object.freeze({ laneCounter: 0.35, threatFit: 0.3, teamSynergy: 0.2, comfort: 0.15 }),
  JUNGLE: Object.freeze({ laneCounter: 0.2, threatFit: 0.35, teamSynergy: 0.3, comfort: 0.15 }),
  BOT: Object.freeze({ laneCounter: 0.2, threatFit: 0.35, teamSynergy: 0.3, comfort: 0.15 }),
  SUPPORT: Object.freeze({ laneCounter: 0.2, threatFit: 0.35, teamSynergy: 0.3, comfort: 0.15 }),
});

export const COUNTER_TAG_MAP = Object.freeze({
  HEAVY_HEAL: Object.freeze(["is_anti_heal"]),
  HEAVY_SHIELD: Object.freeze(["is_anti_shield"]),
  HEAVY_CC: Object.freeze(["gives_tenacity", "is_qss"]),
  ARMOR_STACK: Object.freeze(["is_armor_pen", "is_true_damage"]),
  MR_STACK: Object.freeze(["is_magic_pen", "is_true_damage"]),
  HIGH_BURST: Object.freeze(["is_lifeline", "gives_armor", "gives_mr"]),
  MOBILE: Object.freeze(["is_point_click_cc"]),
  POKE: Object.freeze(["is_sustain", "gives_mr"]),
});

function normalizedName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function championEntry(championCatalog, name) {
  const normalized = normalizedName(name);
  return Object.entries(championCatalog ?? {})
    .find(([champion]) => normalizedName(champion) === normalized)?.[1] ?? {};
}

function includesName(values, name) {
  const normalized = normalizedName(name);
  return (values ?? []).some((value) => normalizedName(value) === normalized);
}

function clamp(value) {
  return Math.max(0, Math.min(1, value));
}

function laneCounterScore(candidate, opponent, candidateName, laneOpponentName) {
  if (!laneOpponentName) return { score: 0.5, reason: "No lane opponent is known; lane matchup is neutral." };

  if (includesName(candidate.laneOpponentSoftCounters, laneOpponentName)) {
    return { score: 1, reason: `Curated lane-counter data favors this pick into ${laneOpponentName}.` };
  }
  if (includesName(candidate.laneOpponentHardCounters, laneOpponentName)) {
    return { score: 0, reason: `Curated hard-counter data favors ${laneOpponentName}.` };
  }
  if (includesName(opponent.laneOpponentSoftCounters, candidateName)) {
    return { score: 1, reason: `Curated soft-counter list for ${laneOpponentName} includes this pick.` };
  }
  if (includesName(opponent.laneOpponentHardCounters, candidateName)) {
    return { score: 0, reason: `Curated hard-counter list for ${laneOpponentName} includes this pick.` };
  }

  let score = 0.5;
  const reasons = ["No direct curated counter relationship; lane matchup starts neutral."];
  if (candidate.damageType && opponent.damageType && candidate.damageType !== opponent.damageType) {
    score += 0.3;
    reasons.push("Different damage profiles add a matchup-fit bonus.");
  }
  if ((candidate.threatTags ?? []).includes("RANGED") && !(opponent.threatTags ?? []).includes("RANGED")) {
    score += 0.2;
    reasons.push("Ranged lane pressure adds a matchup-fit bonus.");
  }
  return { score: clamp(score), reason: reasons.join(" ") };
}

function itemMatchesCounterTag(item, counterTags) {
  return counterTags.some((tag) => item?.tacticalTags?.[tag] === true);
}

function threatFitScore({ candidateName, laneOpponentName, role, allies, enemies, championCatalog, itemCatalog }) {
  const opponent = laneOpponentName ? championEntry(championCatalog, laneOpponentName) : null;
  const threats = opponent?.threatTags ?? [];
  if (!threats.length || !Object.keys(itemCatalog ?? {}).length) return 0.5;

  const recommendations = recommendItemsForChampion({
    championName: candidateName,
    role,
    laneOpponentName,
    allyChampions: allies,
    enemyChampions: enemies,
    championCatalog,
    itemCatalog,
  });
  const recommended = recommendations.coreItems;
  const configuredIds = new Set((championEntry(championCatalog, candidateName).recommendedCoreItems ?? []).map(String));
  let score = 0;
  let matched = 0;

  for (const threat of threats) {
    const counterTags = COUNTER_TAG_MAP[threat];
    if (!counterTags) continue;
    const matching = recommended.filter((recommendation) => {
      const item = itemCatalog[String(recommendation.id)];
      return itemMatchesCounterTag(item, counterTags);
    });
    if (!matching.length) continue;
    matched += 1;
    score += matching.some((item) => configuredIds.has(String(item.id))) ? 0.3 : 0.5;
  }

  return matched ? clamp(score / Math.max(1, threats.filter((threat) => COUNTER_TAG_MAP[threat]).length)) : 0;
}

function teamSynergyScore(candidate, role, allies, championCatalog) {
  const allyProfiles = allies.map((name) => championEntry(championCatalog, name));
  const has = (profile, tag) => (profile.archetypes ?? []).includes(tag);
  const engageCount = allyProfiles.filter((profile) => has(profile, "ENGAGE")).length;
  const tankCount = allyProfiles.filter((profile) => has(profile, "TANK")).length;
  const apCount = allyProfiles.filter((profile) => profile.damageType === "AP").length;
  const adCount = allyProfiles.filter((profile) => profile.damageType === "AD").length;
  let score = 0.5;

  if (has(candidate, "ENGAGE") && engageCount >= 2) score += 0.2;
  if (has(candidate, "TANK") && tankCount === 0) score += 0.4;
  if (candidate.damageType === "AP" && apCount >= 3) score -= 0.2;
  if (candidate.damageType === "AD" && adCount >= 3) score -= 0.2;
  if (role === "SUPPORT" && has(candidate, "ENCHANTER")
    && !allyProfiles.some((profile) => has(profile, "ENCHANTER"))) score += 0.2;

  return clamp(score);
}

export function scoreCounterCandidate({
  candidateName,
  laneOpponentName = null,
  role,
  allyChampions = [],
  enemyChampions = [],
  championCatalog = {},
  itemCatalog = {},
}) {
  const candidate = { ...championEntry(championCatalog, candidateName) };
  const opponent = laneOpponentName ? championEntry(championCatalog, laneOpponentName) : {};
  const lane = laneCounterScore(candidate, opponent, candidateName, laneOpponentName);
  const threatFit = threatFitScore({
    candidateName,
    laneOpponentName,
    role,
    allies: allyChampions,
    enemies: enemyChampions,
    championCatalog,
    itemCatalog,
  });
  const teamSynergy = teamSynergyScore(candidate, role, allyChampions, championCatalog);
  const comfort = 0.5;
  const components = {
    laneCounter: lane.score,
    threatFit,
    teamSynergy,
    comfort,
  };
  const weights = COUNTER_WEIGHTS[role] ?? COUNTER_WEIGHTS.MID;
  const total = Object.entries(weights).reduce((sum, [key, weight]) => sum + components[key] * weight, 0) * 100;
  const reasons = [lane.reason];
  if (threatFit > 0) reasons.push(`Suggested core-item tags overlap visible threats (${Math.round(threatFit * 100)}% threat fit).`);
  if (teamSynergy !== 0.5) reasons.push("Team composition adjusts the synergy score.");
  reasons.push("Comfort is neutral (0.5); player-level/high-elo pick-rate data is unavailable.");

  return {
    total: Number(total.toFixed(2)),
    reasons,
    components: Object.fromEntries(Object.entries(components).map(([key, value]) => [key, Number(value.toFixed(3))])),
  };
}