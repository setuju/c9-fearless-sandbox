import { findChampionEntry } from "./champions.mjs";

/**
 * Extended scoring for the Coach Stress-Test Sandbox.
 *
 * Implements the 4-component formula from docs/05-DIRECTION-DECISION.md:
 *   100 × (0.25 × action + 0.25 × role + 0.35 × archetype + 0.15 × slot)
 *
 * Components are normalized to [0, 1]. Missing components are DROPPED
 * (not imputed) and remaining weights are renormalized. Coverage is
 * reported as the fraction of the original weight mass that was usable.
 *
 * This module is additive — it does not modify the existing scoreForecast
 * in session.mjs. Callers can adopt it incrementally.
 */

const WEIGHTS = Object.freeze({
  action: 0.25,
  role: 0.25,
  archetype: 0.35,
  slot: 0.15,
});

function normalized(value) {
  return String(value ?? "").trim().toLocaleLowerCase("en-US");
}

function actionComponent(actual, forecast) {
  const actionTypeMatch = normalized(actual.type) === normalized(forecast.type);
  const characterMatch = normalized(actual.character) === normalized(forecast.character);
  return (actionTypeMatch ? 0.5 : 0) + (characterMatch ? 0.5 : 0);
}

function roleComponent(predictedRoles, actualRoles) {
  if (!predictedRoles || !actualRoles) return null;
  return predictedRoles.some((role) => actualRoles.includes(role)) ? 1 : 0;
}

function archetypeComponent(predictedArchetypes, actualArchetypes) {
  if (!predictedArchetypes || !actualArchetypes) return null;
  const intersection = predictedArchetypes.filter((a) => actualArchetypes.includes(a));
  const union = new Set([...predictedArchetypes, ...actualArchetypes]);
  return union.size === 0 ? null : intersection.length / union.size;
}

function slotComponent(predictedSlot, actualSlot) {
  if (typeof predictedSlot !== "number" || typeof actualSlot !== "number") return null;
  const delta = Math.abs(predictedSlot - actualSlot);
  return Math.max(0, 1 - delta / 5);
}

export function scoreForecastDetailed(actual, forecast, championRoles = {}) {
  const predictedMeta = findChampionEntry(championRoles, forecast.character);
  const actualMeta = findChampionEntry(championRoles, actual.character);

  const components = {
    action: actionComponent(actual, forecast),
    role: roleComponent(predictedMeta?.roles, actualMeta?.roles),
    archetype: archetypeComponent(predictedMeta?.archetypes, actualMeta?.archetypes),
    slot: slotComponent(forecast.slot, actual.slot),
  };

  const available = Object.entries(components)
    .filter(([, score]) => score !== null)
    .map(([name, score]) => ({ name, weight: WEIGHTS[name], score }));

  const totalWeight = available.reduce((sum, c) => sum + c.weight, 0);
  const coverage = totalWeight;

  const total = totalWeight > 0
    ? (available.reduce((sum, c) => sum + c.weight * c.score, 0) / totalWeight) * 100
    : 0;

  return {
    components,
    total: Number(total.toFixed(2)),
    coverage: Number(coverage.toFixed(4)),
    missing: Object.entries(components)
      .filter(([, score]) => score === null)
      .map(([name]) => name),
  };
}

export function loadChampionRoles(source) {
  if (!source || typeof source !== "object") {
    throw new Error("Champion role data must be an object.");
  }
  if (!source.champions || typeof source.champions !== "object") {
    throw new Error("Champion role data must contain a champions map.");
  }
  return source.champions;
}
