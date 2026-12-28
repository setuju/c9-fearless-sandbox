import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { COUNTER_WEIGHTS, scoreCounterCandidate } from "../src/counterEngine.mjs";

const realChampionCatalog = createRequire(import.meta.url)("../src/champion-roles.json").champions;

const championCatalog = {
  Sylas: {
    roles: ["MID", "TOP"],
    archetypes: ["DIVER"],
    damageType: "AP",
    attackStyle: "BURST",
    threatTags: ["MOBILE", "HIGH_BURST"],
    laneOpponentSoftCounters: ["Malphite"],
    laneOpponentHardCounters: [],
    recommendedCoreItems: [],
  },
  Malphite: {
    roles: ["TOP"],
    archetypes: ["TANK", "ENGAGE"],
    damageType: "AP",
    attackStyle: "FRONTLINE",
    threatTags: ["HEAVY_CC", "TANK"],
    laneOpponentSoftCounters: [],
    laneOpponentHardCounters: [],
    recommendedCoreItems: [],
  },
  Aatrox: {
    roles: ["TOP"],
    archetypes: ["BRUISER"],
    damageType: "AD",
    attackStyle: "SUSTAINED_DPS",
    threatTags: ["HEAVY_HEAL"],
    recommendedCoreItems: [],
  },
  Uncurated: {
    roles: ["TOP"],
    archetypes: [],
    damageType: "AP",
    attackStyle: "SPELL_WEAVER",
    threatTags: [],
    recommendedCoreItems: [],
  },
  Countered: {
    roles: ["TOP"],
    archetypes: [],
    damageType: "AP",
    attackStyle: "SPELL_WEAVER",
    threatTags: [],
    laneOpponentSoftCounters: [],
    laneOpponentHardCounters: ["Malphite"],
    recommendedCoreItems: [],
  },
};

test("curated lane counter is strongly preferred", () => {
  const score = scoreCounterCandidate({
    candidateName: "Sylas",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog,
  });
  assert.ok(score.components.laneCounter >= 0.8);
  assert.ok(score.total >= 70);
  assert.ok(score.reasons.some((reason) => /Malphite/i.test(reason)));
});

test("jungle weights team synergy above lane counter", () => {
  assert.ok(COUNTER_WEIGHTS.JUNGLE.teamSynergy > COUNTER_WEIGHTS.JUNGLE.laneCounter);
  const score = scoreCounterCandidate({
    candidateName: "Aatrox",
    laneOpponentName: null,
    role: "JUNGLE",
    championCatalog,
  });
  assert.equal(score.components.laneCounter, 0.5);
});

test("uncurated matchup remains neutral and does not throw", () => {
  const score = scoreCounterCandidate({
    candidateName: "Uncurated",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog,
  });
  assert.equal(score.components.laneCounter, 0.5);
  assert.equal(Number.isFinite(score.total), true);
});

test("candidate listed in the opponent hard-counter list lifts the lane score", () => {
  const catalog = {
    ...championCatalog,
    Malphite: { ...championCatalog.Malphite, laneOpponentHardCounters: ["Countered"] },
    Countered: { ...championCatalog.Countered, laneOpponentHardCounters: [] },
  };
  const score = scoreCounterCandidate({
    candidateName: "Countered",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog: catalog,
  });
  assert.equal(score.components.laneCounter, 1);
});

test("opponent listed in the candidate hard-counter list suppresses the lane score", () => {
  const catalog = {
    ...championCatalog,
    Malphite: { ...championCatalog.Malphite, laneOpponentHardCounters: [] },
    Countered: { ...championCatalog.Countered, laneOpponentHardCounters: ["Malphite"] },
  };
  const score = scoreCounterCandidate({
    candidateName: "Countered",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog: catalog,
  });
  assert.equal(score.components.laneCounter, 0);
});

test("real champion data: hard-counter direction follows laneOpponentHardCounters semantics", () => {
  const score = (candidateName, laneOpponentName) => scoreCounterCandidate({
    candidateName,
    laneOpponentName,
    role: "TOP",
    championCatalog: realChampionCatalog,
  }).components.laneCounter;
  assert.equal(score("Fiora", "Ornn"), 1);
  assert.equal(score("Ornn", "Fiora"), 0);
  assert.equal(score("Caitlyn", "Zeri"), 1);
  assert.equal(score("Zeri", "Caitlyn"), 0);
});

test("opponent soft-counter list lowers the lane score less than a hard counter", () => {
  const catalog = {
    ...championCatalog,
    Malphite: { ...championCatalog.Malphite, laneOpponentHardCounters: [], laneOpponentSoftCounters: ["Countered"] },
    Countered: { ...championCatalog.Countered, laneOpponentHardCounters: [] },
  };
  const score = scoreCounterCandidate({
    candidateName: "Countered",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog: catalog,
  });
  assert.equal(score.components.laneCounter, 0.2);
});
const threatCatalog = {
  ...championCatalog,
  Healer: {
    roles: ["TOP"],
    archetypes: ["BRUISER"],
    damageType: "AD",
    attackStyle: "SUSTAINED_DPS",
    threatTags: ["HEAVY_HEAL"],
    recommendedCoreItems: [],
  },
};

function threatItem(id, tacticalTags) {
  return {
    id,
    name: `Item ${id}`,
    category: "LEGENDARY",
    gold: { total: 3000, base: 1200, purchasable: true },
    tags: [],
    tacticalTags,
    stats: {},
    from: [],
    into: [],
  };
}

test("threat fit is 1 when a counter item covers every mapped threat", () => {
  const itemCatalog = { "3033": threatItem("3033", { is_anti_heal: true }) };
  const score = scoreCounterCandidate({
    candidateName: "Aatrox",
    laneOpponentName: "Healer",
    role: "TOP",
    championCatalog: threatCatalog,
    itemCatalog,
  });
  assert.equal(score.components.threatFit, 1);
});

test("threat fit is 0 when no visible item covers the threat", () => {
  const itemCatalog = { "1001": threatItem("1001", { is_anti_heal: false }) };
  const score = scoreCounterCandidate({
    candidateName: "Aatrox",
    laneOpponentName: "Healer",
    role: "TOP",
    championCatalog: threatCatalog,
    itemCatalog,
  });
  assert.equal(score.components.threatFit, 0);
});

test("threat fit stays within 0..1 for every component", () => {
  const itemCatalog = { "3033": threatItem("3033", { is_anti_heal: true }) };
  for (const laneOpponentName of [null, "Healer", "Malphite"]) {
    const score = scoreCounterCandidate({
      candidateName: "Aatrox",
      laneOpponentName,
      role: "TOP",
      championCatalog: threatCatalog,
      itemCatalog,
    });
    for (const value of Object.values(score.components)) {
      assert.ok(value >= 0 && value <= 1, `component out of range: ${value}`);
    }
  }
});
