import { COUNTER_ITEM_MAP, recommendItemsForChampion } from "./itemRecommender.mjs";
import { scoreCounterCandidate } from "./counterEngine.mjs";
import { DRAFT_SEQUENCE, ROLES, picksForSide } from "./draftEngine.mjs";
import { getExclusiveGroup } from "./items.mjs";
import { analyzeEscort } from "./escortAnalysis.mjs";

const clamp = (value) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.5));

function entryFor(championCatalog, name) {
  const normalized = String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
  return Object.entries(championCatalog ?? {}).find(([candidate]) => (
    candidate.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "") === normalized
  ))?.[1] ?? {};
}

function tagCount(picks, championCatalog, predicate) {
  return picks.filter((pick) => predicate(entryFor(championCatalog, pick.champion))).length;
}

function average(values, fallback = 0.5) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
}

function itemMatchesChampion(item, profile) {
  if (!item) return false;
  const tags = new Set((item.tags ?? []).map((tag) => String(tag).toLocaleLowerCase("en-US")));
  const stats = item.stats ?? {};
  const hasAp = tags.has("spelldamage") || tags.has("magicpenetration")
    || item.tacticalTags?.is_magic_pen || Number(stats.FlatMagicDamageMod ?? 0) > 0;
  const hasAd = tags.has("physicaldamage") || tags.has("armorpenetration")
    || item.tacticalTags?.is_armor_pen || Number(stats.FlatPhysicalDamageMod ?? 0) > 0
    || item.tacticalTags?.is_crit || Number(stats.PercentAttackSpeedMod ?? 0) > 0;
  const hasDefense = tags.has("health") || tags.has("armor") || tags.has("spellblock")
    || item.tacticalTags?.gives_armor || item.tacticalTags?.gives_mr
    || Number(stats.FlatHPPoolMod ?? 0) > 0;
  if (["FRONTLINE", "ENCHANTER"].includes(profile.attackStyle)) return hasDefense || tags.has("abilityhaste");
  if (profile.damageType === "AP") return hasAp || tags.has("abilityhaste") || tags.has("mana");
  if (profile.damageType === "AD") return hasAd || tags.has("abilityhaste");
  if (profile.damageType === "HYBRID") return hasAp || hasAd || tags.has("abilityhaste");
  return hasAp || hasAd || hasDefense || tags.has("abilityhaste");
}

function unmappedThreatCountFor(enemyPicks, championCatalog) {
  const enemyThreats = [...new Set(enemyPicks.flatMap((pick) => entryFor(championCatalog, pick.champion).threatTags ?? []))];
  return enemyThreats.filter((threat) => !Object.hasOwn(COUNTER_ITEM_MAP, threat)).length;
}

function itemBuildFactors(itemAdvice, enemyPicks, championCatalog, itemCatalog) {
  const coreCoverage = average(itemAdvice.map((advice) => Math.min(1, (advice.coreItems?.length ?? 0) / 3)), 0.5);
  const scalingFit = average(itemAdvice.map((advice) => {
    const profile = entryFor(championCatalog, advice.champion);
    const core = advice.coreItems ?? [];
    return core.length ? core.filter((item) => itemMatchesChampion(itemCatalog?.[String(item.id)], profile)).length / core.length : 0;
  }), 0.5);
  const enemyThreats = [...new Set(enemyPicks.flatMap((pick) => entryFor(championCatalog, pick.champion).threatTags ?? []))];
  const mappedThreats = enemyThreats.filter((threat) => Object.hasOwn(COUNTER_ITEM_MAP, threat));
  const unmappedThreatCount = enemyThreats.length - mappedThreats.length;
  const coveredThreats = new Set(itemAdvice.flatMap((advice) => advice.counterItems ?? [])
    .flatMap((item) => String(item.counters ?? "").split(",").map((threat) => threat.trim()).filter(Boolean)));
  const threatCoverage = mappedThreats.length
    ? mappedThreats.filter((threat) => coveredThreats.has(threat)).length / mappedThreats.length
    : 0.5;
  const synergy = itemAdvice.length
    ? average(itemAdvice.map((advice) => advice.teamSynergyItems?.length ? 1 : 0.5))
    : 0.5;
  const coherence = average(itemAdvice.map((advice) => {
    const usedGroups = [];
    let conflicts = 0;
    for (const item of advice.coreItems ?? []) {
      const group = getExclusiveGroup(item.id);
      if (group && usedGroups.some((usedGroup) => usedGroup.some((id) => group.includes(id)))) conflicts += 1;
      if (group) usedGroups.push(group);
    }
    return 1 - (conflicts / Math.max(1, advice.coreItems?.length ?? 0));
  }), 0.5);
  return {
    coreCoverage,
    scalingFit,
    enemyThreatCoverage: threatCoverage,
    unmappedThreatCount,
    teamSynergyCoverage: synergy,
    buildCoherence: coherence,
    score: clamp(coreCoverage * 0.3 + scalingFit * 0.25 + threatCoverage * 0.25 + synergy * 0.1 + coherence * 0.1),
  };
}

function teamFactors(session, side, championCatalog, itemCatalog, itemCatalogAvailable) {
  const picks = picksForSide(session, side);
  const roleCoverage = new Set(picks.map((pick) => pick.role).filter((role) => ROLES.includes(role))).size / ROLES.length;
  const frontline = tagCount(picks, championCatalog, (entry) => (
    (entry.archetypes ?? []).some((tag) => ["TANK", "BRUISER", "FRONTLINE"].includes(tag))
  ));
  const engage = tagCount(picks, championCatalog, (entry) => (
    (entry.archetypes ?? []).some((tag) => ["ENGAGE", "CATCH", "HARD_CC"].includes(tag))
    || (entry.threatTags ?? []).includes("HEAVY_CC")
  ));
  const damage = picks.reduce((counts, pick) => {
    const type = entryFor(championCatalog, pick.champion).damageType;
    if (type === "AP") counts.ap += 1;
    else if (type === "AD") counts.ad += 1;
    else if (type === "HYBRID") { counts.ap += 0.5; counts.ad += 0.5; }
    return counts;
  }, { ap: 0, ad: 0 });
  const damageTotal = damage.ap + damage.ad;
  const damageBalance = damageTotal ? 1 - Math.abs(damage.ap - damage.ad) / damageTotal : 0.5;
  const enemies = picksForSide(session, side === "blue" ? "red" : "blue");
  const matchupScores = picks.map((pick) => {
    const opponent = enemies.find((candidate) => candidate.role === pick.role);
    return scoreCounterCandidate({
      candidateName: pick.champion,
      laneOpponentName: opponent?.champion ?? null,
      role: pick.role,
      allyChampions: picks.filter((candidate) => candidate.champion !== pick.champion).map((candidate) => candidate.champion),
      enemyChampions: enemies.map((candidate) => candidate.champion),
      championCatalog,
      itemCatalog,
    });
  });
  const laneMatchup = average(matchupScores.map((score) => score.components.laneCounter));
  const threatFit = average(matchupScores.map((score) => score.components.threatFit));
  const archetypeSynergy = average(matchupScores.map((score) => score.components.teamSynergy));
  const roleWeightedCounterFit = average(matchupScores.map((score) => score.total / 100));
  const frontlineCoverage = Math.min(1, frontline / 2);
  const engageCoverage = Math.min(1, engage / 2);
  const draftScore = clamp(
    roleCoverage * 0.2
    + frontlineCoverage * 0.15
    + engageCoverage * 0.1
    + damageBalance * 0.15
    + roleWeightedCounterFit * 0.4,
  );

  const itemAdvice = picks.map((pick) => {
    const laneOpponentName = enemies.find((candidate) => candidate.role === pick.role)?.champion ?? null;
    const result = recommendItemsForChampion({
      championName: pick.champion,
      role: pick.role,
      laneOpponentName,
      allyChampions: picks.filter((candidate) => candidate.champion !== pick.champion).map((candidate) => candidate.champion),
      enemyChampions: enemies.map((candidate) => candidate.champion),
      championCatalog,
      itemCatalog,
    });
    return { side, role: pick.role, champion: pick.champion, laneOpponent: laneOpponentName, ...result };
  });
  const itemBuild = itemCatalogAvailable
    ? itemBuildFactors(itemAdvice, enemies, championCatalog, itemCatalog)
    : {
      coreCoverage: 0.5,
      scalingFit: 0.5,
      enemyThreatCoverage: 0.5,
      unmappedThreatCount: unmappedThreatCountFor(enemies, championCatalog),
      teamSynergyCoverage: 0.5,
      buildCoherence: 0.5,
      score: 0.5,
    };
  const itemSignal = itemBuild.score;

  const mobility = tagCount(picks, championCatalog, (entry) => (
    (entry.threatTags ?? []).includes("MOBILE")
    || (entry.archetypes ?? []).some((tag) => ["MOBILE", "DIVER", "ASSASSIN"].includes(tag))
  ));
  const control = tagCount(picks, championCatalog, (entry) => (
    (entry.threatTags ?? []).includes("HEAVY_CC")
    || (entry.archetypes ?? []).some((tag) => ["ENGAGE", "CATCH", "HARD_CC"].includes(tag))
  ));
  const junglePicks = picks.filter((pick) => pick.role === "JUNGLE");
  const followUpPicks = picks.filter((pick) => ["MID", "SUPPORT", "TOP", "BOT"].includes(pick.role));
  const gankSetup = clamp(
    (junglePicks.length ? 0.25 : 0)
    + (junglePicks.length ? (tagCount(junglePicks, championCatalog, (entry) => (
      (entry.threatTags ?? []).includes("MOBILE") || (entry.archetypes ?? []).includes("ENGAGE")
    )) ? 0.25 : 0.1) : 0)
    + Math.min(0.3, control * 0.075)
    + Math.min(0.2, mobility * 0.05)
    + (followUpPicks.some((pick) => pick.role === "MID") && control > 0 ? 0.1 : 0),
  );

  return {
    picks,
    roleCoverage,
    frontline,
    frontlineCoverage,
    engage,
    engageCoverage,
    damageMix: { ap: damage.ap, ad: damage.ad, balance: damageBalance },
    laneMatchup,
    threatFit,
    archetypeSynergy,
    roleWeightedCounterFit,
    draftFactors: {
      roleCoverage,
      frontlineCoverage,
      engageSetup: engageCoverage,
      damageBalance,
      laneCounter: laneMatchup,
      threatFit,
      archetypeSynergy,
      roleWeightedCounterFit,
    },
    draftScore,
    itemSignal,
    itemBuild,
    itemAdvice,
    gankSetup,
    mobility,
    control,
  };
}

function percentageFor(first, second) {
  const projection = 50 + 50 * Math.tanh((first - second) * 2.2);
  return Number(Math.max(0, Math.min(100, projection)).toFixed(1));
}

function sideLabel(side) {
  return side === "blue" ? "Blue" : "Red";
}

function makeCoachCorner(primary, opposing, championCatalog, itemCatalogAvailable, options = {}) {
  const draftMessages = primary.picks.map((pick) => {
    const profile = entryFor(championCatalog, pick.champion);
    const archetypes = profile.archetypes ?? [];
    return `${pick.role} · ${pick.champion}: use ${(archetypes.slice(0, 2).join(" / ") || "the champion's documented kit")} to support the team's drafted engage and damage balance; role assignment is a planning input, not an observed lane result.`;
  });
  if (!draftMessages.length) draftMessages.push("No mapped picks are available for role-specific draft advice.");

  const itemAdvice = primary.itemAdvice.map((pick) => (
    `${pick.role} · ${pick.champion}: core ${pick.coreItems?.map((item) => item.name).join(", ") || "not available"}; counter ${pick.counterItems?.map((item) => item.name).join(", ") || "none matched"}; team ${pick.teamSynergyItems?.map((item) => item.name).join(", ") || "none matched"}. ${itemCatalogAvailable ? "Recommendation heuristic only; no match purchase history is present." : "Item catalog unavailable; no item projection is evidence-backed."}`
  ));
  if (!itemAdvice.length) itemAdvice.push("No item advice is available until role picks are assigned.");

  const gankingGuide = [
    `Set a gank after the ${primary.gankSetup >= 0.65 ? "draft shows useful setup" : "target lane has a wave/health advantage"}; coordinate the jungler with the lane's crowd control and track the opponent's escape cooldowns.`,
    "Use Support as a second roamer only after the bot wave is safe to leave; do not infer a guaranteed gank from champion tags.",
  ];
  const minionMonsterGuide = {
    minions: [
      "Last-hit when no immediate wave crash is needed; thin an incoming wave before freezing near your tower.",
      "Fast-push only to crash before a recall, roam, or objective setup; avoid leaving a large enemy wave to damage your tower.",
    ],
    monsters: [
      "Clear camps in route order and preserve enough health and cooldowns to contest a nearby neutral objective.",
      "Before Void Grubs, Rift Herald, elemental Drake, Atakhan, or Baron, establish lane priority, vision, and numbers; trade the opposite side when contesting is unfavorable.",
    ],
  };
  const enemyCounterplay = opposing.picks.map((pick) => {
    const profile = entryFor(championCatalog, pick.champion);
    const threats = profile.threatTags ?? [];
    return `${pick.role} · ${pick.champion}: ${(threats.length ? `respect ${threats.join(", ")} pressure` : "specific threat tags are not curated; scout the champion's actual cooldowns")} and preserve a disengage or peel option.`;
  });
  if (!enemyCounterplay.length) enemyCounterplay.push("Enemy picks are not yet available; use vision and cooldown tracking rather than assuming a matchup.");

  const mid = primary.picks.find((pick) => pick.role === "MID");
  const top = primary.picks.find((pick) => pick.role === "TOP");
  const support = primary.picks.find((pick) => pick.role === "SUPPORT");
  const jungle = primary.picks.find((pick) => pick.role === "JUNGLE");
  const roleItemContext = (role) => {
    const advice = primary.itemAdvice.find((item) => item.role === role);
    if (!advice) return `${role}: role assignment is not available.`;
    const counters = advice.counterItems?.map((item) => item.name).join(", ") || "no curated counter item matched";
    const core = advice.coreItems?.[0]?.name ?? "no core recommendation available";
    return `${role}: same-role matchup vs ${advice.laneOpponent ?? "unknown"}; counter suggestion ${counters}; first listed core recommendation ${core}.`;
  };
  const midProfile = entryFor(championCatalog, mid?.champion);
  const topProfile = entryFor(championCatalog, top?.champion);
  const jungleProfile = entryFor(championCatalog, jungle?.champion);
  const midSetup = (midProfile.archetypes ?? []).some((tag) => ["ENGAGE", "CATCH", "HARD_CC"].includes(tag));
  const topSetup = (topProfile.archetypes ?? []).some((tag) => ["ENGAGE", "CATCH", "HARD_CC", "TANK"].includes(tag));
  const jungleCanLink = (jungleProfile.archetypes ?? []).some((tag) => ["ENGAGE", "DIVER", "MOBILE"].includes(tag));
  const prioritizeMid = Boolean(mid && (midSetup || !topSetup));
  const primaryPlan = prioritizeMid ? "Mid first" : "Top lane";
  const why = prioritizeMid
    ? `The current draft gives ${mid?.champion ?? "mid"}${midSetup ? " a listed setup/engage profile" : " the clearer draft connection"}${jungleCanLink ? `, with ${jungle?.champion} able to link the play` : ""}. Verify wave priority and river state before leaving bot.`
    : `The current draft gives ${top?.champion ?? "top"} the clearer listed engage/frontline setup${jungleCanLink ? `, supported by ${jungle?.champion}` : ""}. Look for a safe wave crash, counter-gank, or objective setup; do not force a dive without numbers and health advantage.`;

  const draftEscort = {
    recommendation: primaryPlan,
    support: support?.champion ?? null,
    rationale: why,
    alternative: prioritizeMid
      ? "Top-lane escort is preferable when the top wave is already crashed, a dive/counter-gank is likely, or Grubs/Herald setup has immediate value."
      : "Mid-first is preferable when mid has priority and the play unlocks river/scuttle or an objective rotation. Protect the bot wave before roaming.",
    stateBoundary: "Draft-only guidance: live wave, vision, health, cooldown, gold, objective-timer, and respawn telemetry are not available in a freeform draft.",
    itemContext: `${roleItemContext("SUPPORT")} ${roleItemContext("MID")} ${roleItemContext("TOP")} These are recommendations only; actual purchases and timing are unavailable.`,
  };
  const escortEvidence = options.enrichedFixture
    ? analyzeEscort(primary.picks, options.opponentTeamId ?? null, options.enrichedFixture, draftEscort, championCatalog, options.itemCatalog)
    : {
      ...draftEscort,
      recommendation: primaryPlan.toLocaleLowerCase("en-US").includes("top") ? "TopFirst" : "MidFirst",
      sampleSize: 0,
      winRateWhenMidFirst: null,
      winRateWhenTopFirst: null,
      source: "heuristic",
      fallbackReason: "no_enriched_fixture",
    };
  const destination = escortEvidence.recommendation;
  const gameplayEscort = {
    ...draftEscort,
    ...escortEvidence,
    destination,
    recommendation: destination === "TopFirst" ? "Top lane" : "Mid first",
  };
  return {
    draftMessages,
    itemAdvice,
    itemRecommendations: primary.itemAdvice.map((advice) => ({
      role: advice.role,
      champion: advice.champion,
      laneOpponent: advice.laneOpponent ?? null,
      coreItems: advice.coreItems ?? [],
      counterItems: advice.counterItems ?? [],
      teamSynergyItems: advice.teamSynergyItems ?? [],
    })),
    gankingGuide,
    minionMonsterGuide,
    enemyDraftCounterplay: enemyCounterplay,
    gameplayEscort,
  };
}

const INTENT_DEFAULTS = Object.freeze({ preferredEscort: "Auto", priorityLane: "Auto", playstyle: "Auto" });
const INTENT_WEIGHTS = Object.freeze({ escort: 0.35, priorityLane: 0.35, playstyle: 0.3 });
const PLAYSTYLE_ARCHETYPES = Object.freeze({
  early: ["ENGAGE", "DIVE", "EARLY", "AGGRESSIVE"],
  mid: ["TEAMFIGHT", "UTILITY"],
  late: ["HYPERCARRY", "SCALING", "CONTROL_MAGE"],
});
const PRIORITY_LANE_ARCHETYPES = Object.freeze({
  TOP: ["BRUISER", "DUELIST", "JUGGERNAUT", "SPLITPUSH", "TANK", "FRONTLINE", "ENGAGE", "DIVER", "SCALING", "EARLY_GAME", "TEAMFIGHT"],
  JUNGLE: ["BRUISER", "DIVER", "ENGAGE", "TANK", "EARLY_GAME", "TEAMFIGHT", "ROAM"],
  MID: ["ASSASSIN", "BURST_MAGE", "CONTROL_MAGE", "MAGE", "MOBILE_MAGE", "POKE", "ROAM", "SCALING", "TEAMFIGHT"],
  BOT: ["HYPERCARRY", "MARKSMAN", "MOBILE_MARKSMAN", "SCALING", "UTILITY_ADC", "LANE_BULLY", "POKE", "TEAMFIGHT"],
  SUPPORT: ["ENCHANTER", "ENGAGE", "PEEL", "ROAM", "TANK", "UTILITY_SUPPORT", "POKE", "TEAMFIGHT"],
});

function safeCoachIntent(value) {
  const intent = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const escort = ["Auto", "MidFirst", "TopFirst"].includes(intent.preferredEscort)
    ? intent.preferredEscort : INTENT_DEFAULTS.preferredEscort;
  const lane = ["Auto", "TOP", "JUNGLE", "MID", "BOT", "SUPPORT"].includes(intent.priorityLane)
    ? intent.priorityLane : INTENT_DEFAULTS.priorityLane;
  const playstyle = ["Auto", "early", "mid", "late"].includes(intent.playstyle)
    ? intent.playstyle : INTENT_DEFAULTS.playstyle;
  return { preferredEscort: escort, priorityLane: lane, playstyle };
}

function escortDestination(escort) {
  const value = String(escort?.destination ?? escort?.recommendation ?? "").toLocaleLowerCase("en-US");
  if (value === "topfirst" || value.includes("top")) return "TopFirst";
  if (value === "midfirst" || value.includes("mid")) return "MidFirst";
  return "MidFirst";
}

function pickMetadataFit(pick, championCatalog) {
  const profile = entryFor(championCatalog, pick.champion);
  const roles = Array.isArray(profile.roles) ? profile.roles : [];
  if (!roles.length) return 50;
  if (!roles.includes(pick.role)) return 0;
  const archetypes = Array.isArray(profile.archetypes) ? profile.archetypes : [];
  if (!archetypes.length) return 50;
  return archetypes.some((archetype) => PRIORITY_LANE_ARCHETYPES[pick.role]?.includes(archetype)) ? 100 : 50;
}

export function buildIntentAlignment(session = {}, championCatalog = {}, gameplayEscort = null) {
  const intent = safeCoachIntent(session.coachIntent);
  const side = session.userSide === "red" ? "red" : "blue";
  const picks = picksForSide(session, side);
  const knownCatalog = championCatalog && typeof championCatalog === "object"
    && !Array.isArray(championCatalog) && Object.keys(championCatalog).length > 0;
  const fallbackLog = [...new Set(picks
    .filter((pick) => !Object.keys(championCatalog ?? {}).some((name) => (
      name.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
        === String(pick.champion ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
    )))
    .map((pick) => String(pick.champion ?? "Unknown champion")))];
  const recommendedEscort = escortDestination(gameplayEscort);
  const priorityPicks = intent.priorityLane === "Auto"
    ? [] : picks.filter((pick) => pick.role === intent.priorityLane);
  const comfortScore = priorityPicks.length
    ? average(priorityPicks.map((pick) => pickMetadataFit(pick, championCatalog)))
    : 0;
  const prioritySupported = intent.priorityLane === "Auto"
    || (priorityPicks.length >= 1 && comfortScore >= 50);
  const selectedPlaystyleTags = PLAYSTYLE_ARCHETYPES[intent.playstyle] ?? [];
  const archetypesFound = [...new Set(picks.flatMap((pick) => entryFor(championCatalog, pick.champion).archetypes ?? []))]
    .sort((left, right) => left.localeCompare(right, "en-US"));
  const playstyleCount = intent.playstyle === "Auto"
    ? 0
    : picks.filter((pick) => (entryFor(championCatalog, pick.champion).archetypes ?? [])
      .some((archetype) => selectedPlaystyleTags.includes(archetype))).length;
  const playstyleSupported = intent.playstyle === "Auto" || playstyleCount >= 2;
  const escortSupported = intent.preferredEscort === "Auto" || intent.preferredEscort === recommendedEscort;
  const breakdown = {
    escort: {
      preferred: intent.preferredEscort === "Auto" ? null : intent.preferredEscort,
      recommended: recommendedEscort,
      supported: escortSupported,
      contribution: intent.preferredEscort === "Auto" ? 100 : escortSupported ? 100 : 30,
      note: intent.preferredEscort === "Auto"
        ? "No escort preference was specified; the draft recommendation is shown as guidance."
        : escortSupported
          ? `The draft's ${recommendedEscort} escort recommendation matches your preference.`
          : `The draft supports ${recommendedEscort}, not the preferred ${intent.preferredEscort}.`,
    },
    priorityLane: {
      lane: intent.priorityLane === "Auto" ? null : intent.priorityLane,
      comfortScore: intent.priorityLane === "Auto" ? 100 : comfortScore,
      picksInLane: priorityPicks.length,
      supported: prioritySupported,
      contribution: intent.priorityLane === "Auto" ? 100 : prioritySupported ? comfortScore : comfortScore * 0.5,
      note: intent.priorityLane === "Auto"
        ? "No priority lane was specified."
        : priorityPicks.length === 0
          ? `No pick is assigned to ${intent.priorityLane}.`
          : `Curated role/archetype fit proxy for ${intent.priorityLane} picks; this is not player comfort.`
    },
    playstyle: {
      preferred: intent.playstyle === "Auto" ? null : intent.playstyle,
      archetypesFound,
      count: playstyleCount,
      supported: playstyleSupported,
      contribution: intent.playstyle === "Auto"
        ? 100 : playstyleSupported ? Math.min(100, playstyleCount * 34) : playstyleCount * 17,
      note: intent.playstyle === "Auto"
        ? "No playstyle preference was specified."
        : `${playstyleCount} pick${playstyleCount === 1 ? "" : "s"} match the mapped ${intent.playstyle} archetypes.`,
    },
  };

  const conflicts = [];
  if (intent.preferredEscort !== "Auto" && !escortSupported) {
    conflicts.push({
      field: "escort",
      message: `You prefer ${intent.preferredEscort} but the draft supports ${recommendedEscort}; consider a ${intent.preferredEscort === "TopFirst" ? "top-priority" : "mid-priority"} pick in a follow-up draft.`,
    });
  }
  if (intent.priorityLane !== "Auto" && !prioritySupported) {
    conflicts.push({
      field: "priorityLane",
      message: priorityPicks.length
        ? `You prioritized ${intent.priorityLane}, but its picks have a ${Math.round(comfortScore)}% metadata role-fit proxy; consider role-compatible picks.`
        : `You prioritized ${intent.priorityLane}, but no pick is assigned there; consider securing a ${intent.priorityLane} pick.`,
    });
  }
  if (intent.playstyle !== "Auto" && !playstyleSupported) {
    conflicts.push({
      field: "playstyle",
      message: `You prefer ${intent.playstyle} play, but only ${playstyleCount} pick matches its mapped archetypes; consider adding a complementary pick.`,
    });
  }

  const notes = [
    "Coach intent alignment is a deterministic heuristic, not empirical match data.",
    "Priority-lane fit uses curated role metadata and is not player-level comfort.",
    ...(fallbackLog.length ? [`Unmapped champions used neutral metadata: ${fallbackLog.join(", ")}.`] : []),
  ];
  if (!knownCatalog) notes.push("no_champion_roles");
  if (!knownCatalog) {
    for (const field of Object.keys(breakdown)) {
      breakdown[field].supported = true;
      breakdown[field].contribution = 100;
      breakdown[field].note = "no_champion_roles";
    }
    conflicts.length = 0;
  }

  const activeFields = [
    ["escort", intent.preferredEscort !== "Auto"],
    ["priorityLane", intent.priorityLane !== "Auto"],
    ["playstyle", intent.playstyle !== "Auto"],
  ].filter(([, active]) => active);
  const totalWeight = activeFields.reduce((sum, [field]) => sum + INTENT_WEIGHTS[field], 0);
  const score = totalWeight
    ? activeFields.reduce((sum, [field]) => sum + breakdown[field].contribution * INTENT_WEIGHTS[field], 0) / totalWeight
    : 100;

  return {
    score: Number(Math.max(0, Math.min(100, score)).toFixed(1)),
    source: "heuristic",
    breakdown,
    conflicts,
    notes,
    fallbackLog,
  };
}

export function projectPartialDraft(session = {}, championCatalog = {}, itemCatalog = {}) {
  const actions = Array.isArray(session.actions) ? session.actions : [];
  const actionsRecorded = Math.min(DRAFT_SEQUENCE.length, actions.length);
  const isComplete = session.finished === true && actions.length === DRAFT_SEQUENCE.length;
  const completeAnalysis = isComplete
    ? buildPostDraftAnalysis(session, championCatalog, itemCatalog)
    : null;
  const itemCatalogEntries = itemCatalog?.items ?? itemCatalog ?? {};
  const itemCatalogAvailable = itemCatalog?.itemCatalogAvailable !== false
    && Object.keys(itemCatalogEntries).length > 0;
  const blue = teamFactors(session, "blue", championCatalog, itemCatalogEntries, itemCatalogAvailable);
  const red = teamFactors(session, "red", championCatalog, itemCatalogEntries, itemCatalogAvailable);
  const primary = session.userSide === "red" ? red : blue;
  const opposing = session.userSide === "red" ? blue : red;
  const bluePicks = picksForSide(session, "blue");
  const redPicks = picksForSide(session, "red");
  const enoughGankPicks = [bluePicks, redPicks].every((picks) => (
    picks.some((pick) => pick.role === "JUNGLE")
      && picks.some((pick) => pick.role !== "JUNGLE")
  ));
  const draftWinPct = completeAnalysis?.draftWinPct ?? percentageFor(primary.draftScore, opposing.draftScore);
  const fullItemWinPct = completeAnalysis?.fullItemWinPct ?? null;
  const gankingWinPct = completeAnalysis?.gankingWinPct
    ?? (enoughGankPicks ? percentageFor(primary.gankSetup, opposing.gankSetup) : null);
  const gameplayEscort = completeAnalysis?.coachesCorner?.gameplayEscort
    ?? makeCoachCorner(primary, opposing, championCatalog, itemCatalogAvailable, { itemCatalog: itemCatalogEntries }).gameplayEscort;
  const response = {
    partial: true,
    actionsRecorded,
    isComplete,
    liveProjection: {
      draftWinPct,
      fullItemWinPct,
      gankingWinPct,
      gameplayEscort,
      source: "heuristic",
      note: isComplete
        ? "Complete draft projection uses the same deterministic heuristic as post-draft analysis."
        : `Partial projection at action ${actionsRecorded} of ${DRAFT_SEQUENCE.length}`,
    },
  };
  if (session.coachIntent !== undefined) {
    const intent = buildIntentAlignment(session, championCatalog);
    response.intentPreview = {
      score: intent.score,
      supported: intent.conflicts.length === 0,
      nearestConflict: intent.conflicts[0]?.message ?? null,
    };
  }
  return response;
}

export function buildPostDraftAnalysis(session, championCatalog = {}, itemCatalog = {}, options = {}) {
  if (!session?.finished || session.actions?.length !== DRAFT_SEQUENCE.length) return { finished: false };
  const itemCatalogEntries = itemCatalog?.items ?? itemCatalog ?? {};
  const itemCatalogAvailable = options.itemCatalogAvailable ?? (itemCatalog?.itemCatalogAvailable !== false
    && Object.keys(itemCatalogEntries).length > 0);
  const blue = teamFactors(session, "blue", championCatalog, itemCatalogEntries, itemCatalogAvailable);
  const red = teamFactors(session, "red", championCatalog, itemCatalogEntries, itemCatalogAvailable);
  const primarySide = session.userSide === "red" ? "red" : "blue";
  const primary = primarySide === "blue" ? blue : red;
  const opposing = primarySide === "blue" ? red : blue;
  const draftWinPct = percentageFor(primary.draftScore, opposing.draftScore);
  const fullItemWinPct = percentageFor(
    primary.draftScore * 0.55 + primary.itemSignal * 0.45,
    opposing.draftScore * 0.55 + opposing.itemSignal * 0.45,
  );
  const gankingWinPct = percentageFor(primary.gankSetup, opposing.gankSetup);
  const unknownNames = [...new Set(session.actions
    .filter((action) => action.type === "pick" && !Object.keys(championCatalog).some((name) => (
      name.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
        === String(action.champion).toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
    )))
    .map((action) => action.champion))];
  const limitations = [
    "These percentages are deterministic draft heuristics, not observed win rates, match outcome predictions, or guarantees.",
    "The simulator has draft picks but no live match telemetry, player-specific comfort, or historical item purchases.",
    itemCatalogAvailable ? "Item recommendations come from the available item catalog and curated heuristics; no item win rates are available." : "Item catalog is unavailable; item contribution is neutral and the full-item projection is especially limited.",
    ...(unknownNames.length ? [`Uncurated champion metadata: ${unknownNames.join(", " )}; neutral fallbacks were used.`] : []),
  ];

  const tipsAndTricks = [
    `${sideLabel(primarySide)} role coverage is ${Math.round(primary.roleCoverage * 100)}%; check flex assignments before locking the plan.`,
    primary.frontline ? `The draft includes ${primary.frontline} mapped frontline champion${primary.frontline === 1 ? "" : "s"}; use that space to establish vision before objectives.` : "No mapped frontline pick is present; avoid front-to-back fights without a clear catch or poke setup.",
    primary.damageMix.balance < 0.55 ? "Damage is concentrated in one type; plan lane pressure and itemization around opponents building that resistance." : "The mapped damage mix is comparatively balanced; preserve both physical and magic threat angles.",
  ];
  const gameAnalysis = [
    `Draft composition factors: role coverage ${Math.round(primary.roleCoverage * 100)}%, mapped frontline ${primary.frontline}, engage/setup ${primary.engage}, AD/AP balance ${Math.round(primary.damageMix.balance * 100)}%, lane-counter ${Math.round(primary.laneMatchup * 100)}%, mapped threat fit ${Math.round(primary.threatFit * 100)}%, and archetype synergy ${Math.round(primary.archetypeSynergy * 100)}%. The counter fit applies role-specific weights and neutral comfort.`,
    `Full-item heuristic inputs: core coverage ${Math.round(primary.itemBuild.coreCoverage * 100)}%, champion scaling fit ${Math.round(primary.itemBuild.scalingFit * 100)}%, mapped enemy-threat coverage ${Math.round(primary.itemBuild.enemyThreatCoverage * 100)}%, team synergy ${Math.round(primary.itemBuild.teamSynergyCoverage * 100)}%, and exclusive-item coherence ${Math.round(primary.itemBuild.buildCoherence * 100)}%. ${primary.itemBuild.unmappedThreatCount} enemy threat tags have no curated item mapping and are excluded.`,
    `Gank-setup signal ${Math.round(primary.gankSetup * 100)}% reflects mapped control/mobility tags and role presence only; no game events are being observed.`,
  ];
  const coachesCorner = makeCoachCorner(primary, opposing, championCatalog, itemCatalogAvailable, { ...options, itemCatalog });
  const intentAlignment = buildIntentAlignment(session, championCatalog, coachesCorner.gameplayEscort);
  coachesCorner.intentAlignment = intentAlignment;
  const heuristicSource = { source: "heuristic", sampleSize: null };
  return {
    finished: true,
    perspectiveSide: primarySide,
    draftWinPct,
    fullItemWinPct,
    gankingWinPct,
    projectionSources: {
      draftWinPct: heuristicSource,
      fullItemWinPct: heuristicSource,
      gankingWinPct: heuristicSource,
    },
    projectionsBySide: {
      blue: {
        draftWinPct: percentageFor(blue.draftScore, red.draftScore),
        fullItemWinPct: percentageFor(blue.draftScore * 0.55 + blue.itemSignal * 0.45, red.draftScore * 0.55 + red.itemSignal * 0.45),
        gankingWinPct: percentageFor(blue.gankSetup, red.gankSetup),
        sources: { draftWinPct: heuristicSource, fullItemWinPct: heuristicSource, gankingWinPct: heuristicSource },
        draftFactors: blue.draftFactors,
        itemFactors: blue.itemBuild,
      },
      red: {
        draftWinPct: percentageFor(red.draftScore, blue.draftScore),
        fullItemWinPct: percentageFor(red.draftScore * 0.55 + red.itemSignal * 0.45, blue.draftScore * 0.55 + blue.itemSignal * 0.45),
        gankingWinPct: percentageFor(red.gankSetup, blue.gankSetup),
        sources: { draftWinPct: heuristicSource, fullItemWinPct: heuristicSource, gankingWinPct: heuristicSource },
        draftFactors: red.draftFactors,
        itemFactors: red.itemBuild,
      },
    },
    tipsAndTricks,
    gameAnalysis,
    coachesCorner,
    intentAlignment,
    methodology: "Deterministic 0–100 comparison: draft combines role coverage (20%), mapped frontline (15%), engage/setup (10%), AD/AP balance (15%), and role-weighted counter fit (40%); counter fit uses the existing role-specific lane, mapped threat, team-synergy, and neutral-comfort weights. Full-item projection combines draft composition (55%) with recommendation signals (45%), weighting core coverage (30%), curated champion scaling fit (25%), mapped enemy threat coverage (25%), team-synergy suggestions (10%), and exclusive-item coherence (10%). Ganking compares jungle presence, mapped setup/control, mobility, and lane follow-up. Percentages are centered at 50 and scaled from side-to-side heuristic score differences.",
    limitations,
    dataLimitations: {
      observedMatchOutcomes: "not available from the freeform draft",
      itemWinRates: "not available from this fixture",
      playerComfort: "not available from this fixture",
      liveGameplayState: "not available from the freeform draft",
      itemCatalogAvailable,
    },
  };
}