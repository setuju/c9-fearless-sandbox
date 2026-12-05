import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTER_WEIGHTS, scoreCounterCandidate } from "../src/counterEngine.mjs";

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

test("curated hard-counter information suppresses the lane score", () => {
  const score = scoreCounterCandidate({
    candidateName: "Countered",
    laneOpponentName: "Malphite",
    role: "TOP",
    championCatalog,
  });
  assert.equal(score.components.laneCounter, 0);
});