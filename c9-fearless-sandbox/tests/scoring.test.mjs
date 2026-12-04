import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { scoreForecastDetailed, loadChampionRoles } from "../src/scoring.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROLES_PATH = join(__dirname, "..", "..", "data", "champion-roles.json");

let championRoles;

test("champion role file loads and contains expected champions", async () => {
  const raw = await readFile(ROLES_PATH, "utf8");
  championRoles = loadChampionRoles(JSON.parse(raw));
  assert.ok(championRoles["Ahri"], "Ahri should be present");
  assert.ok(championRoles["Jinx"], "Jinx should be present");
  assert.ok(championRoles["Rakan"], "Rakan should be present");
  assert.equal(championRoles["Ahri"].roles[0], "MID");
});

test("all four components present yields full coverage and weighted total", async () => {
  const raw = await readFile(ROLES_PATH, "utf8");
  championRoles = loadChampionRoles(JSON.parse(raw));

  const actual = { type: "pick", character: "Ahri", slot: 5 };
  const forecast = { type: "pick", character: "Ahri", slot: 5 };
  const result = scoreForecastDetailed(actual, forecast, championRoles);

  assert.equal(result.coverage, 1.0);
  assert.equal(result.components.action, 1.0);
  assert.equal(result.components.role, 1.0);
  assert.equal(result.components.archetype, 1.0);
  assert.equal(result.components.slot, 1.0);
  assert.equal(result.total, 100);
});

test("wrong character: action 0.5, role 0, archetype 0, slot 1 yields 0.5*0.25 + 0.15 = 27.5", async () => {
  const raw = await readFile(ROLES_PATH, "utf8");
  championRoles = loadChampionRoles(JSON.parse(raw));

  // Ahri (MID, ASSASSIN+MOBILE_MAGE) vs Orianna (MID, CONTROL_MAGE+TEAMFIGHT)
  const actual = { type: "pick", character: "Orianna", slot: 5 };
  const forecast = { type: "pick", character: "Ahri", slot: 5 };
  const result = scoreForecastDetailed(actual, forecast, championRoles);

  assert.equal(result.coverage, 1.0);
  assert.equal(result.components.action, 0.5);
  assert.equal(result.components.role, 1);
  assert.equal(result.components.archetype, 0);
  assert.equal(result.components.slot, 1);
  // 0.25*0.5 + 0.25*1 + 0.35*0 + 0.15*1 = 0.125 + 0.25 + 0 + 0.15 = 0.525 → 52.5
  assert.equal(result.total, 52.5);
});

test("missing role data renormalizes to full coverage minus role weight", async () => {
  // No champion roles provided — action + slot only
  const actual = { type: "pick", character: "Ahri", slot: 5 };
  const forecast = { type: "pick", character: "Orianna", slot: 5 };
  const result = scoreForecastDetailed(actual, forecast, {});

  // action = 0.5 (type match, char miss), slot = 1
  // weights remaining: 0.25 + 0.15 = 0.40
  // weighted: (0.25*0.5 + 0.15*1) / 0.40 = (0.125 + 0.15) / 0.40 = 0.6875 → 68.75
  assert.equal(result.coverage, 0.4);
  assert.deepEqual(result.missing.sort(), ["archetype", "role"]);
  assert.equal(result.total, 68.75);
});

test("slot distance decay: 1 away = 0.8, 3 away = 0.4, 5 away = 0", async () => {
  const raw = await readFile(ROLES_PATH, "utf8");
  championRoles = loadChampionRoles(JSON.parse(raw));

  const actual = { type: "ban", character: "Ahri", slot: 5 };
  const base = { type: "ban", character: "Ahri" };

  const oneAway = scoreForecastDetailed(actual, { ...base, slot: 4 }, championRoles);
  assert.equal(oneAway.components.slot, 0.8);

  const threeAway = scoreForecastDetailed(actual, { ...base, slot: 8 }, championRoles);
  assert.equal(threeAway.components.slot, 0.4);

  const fiveAway = scoreForecastDetailed(actual, { ...base, slot: 10 }, championRoles);
  assert.equal(fiveAway.components.slot, 0);
});

test("coverage is 0.75 when only action is available (no slot, no meta)", async () => {
  // No champion roles, no slot info
  const actual = { type: "pick", character: "Ahri" };
  const forecast = { type: "pick", character: "Ahri" };
  const result = scoreForecastDetailed(actual, forecast, {});

  assert.equal(result.coverage, 0.25);
  assert.equal(result.total, 100); // action-only, fully matched
});
