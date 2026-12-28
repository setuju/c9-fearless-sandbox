import assert from "node:assert/strict";
import { test } from "node:test";
import { findChampionEntry } from "../src/champions.mjs";
import { scoreForecastDetailed } from "../src/scoring.mjs";
import { submitForecast } from "../src/session.mjs";
import { calculateDraftState } from "../src/draftState.mjs";

test("champion lookup resolves the Data Dragon Velkoz key from punctuated and cased names", () => {
  const entries = { Velkoz: { roles: ["MID"], archetypes: ["CONTROL_MAGE"] } };
  assert.equal(findChampionEntry(entries, "Velkoz"), entries.Velkoz);
  assert.equal(findChampionEntry(entries, "Vel'Koz"), entries.Velkoz);
  assert.equal(findChampionEntry(entries, "VELKOZ"), entries.Velkoz);
  assert.equal(findChampionEntry(entries, "Unknown Champion"), null);
  assert.equal(findChampionEntry(entries, ""), null);
  assert.equal(findChampionEntry(null, "Velkoz"), null);
});

test("forecast role scoring matches champions regardless of case or punctuation", () => {
  const championRoles = { Velkoz: { roles: ["MID"], archetypes: [] } };
  const result = scoreForecastDetailed(
    { type: "pick", character: "Vel'Koz" },
    { type: "pick", character: "velkoz" },
    championRoles,
  );
  assert.equal(result.components.role, 1);
});

test("session slot forecast uses the draft sequence position instead of the actual slot", () => {
  const session = {
    gameNumber: 1,
    seriesId: "series",
    teams: ["coach", "opponent"],
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles: {},
    allGames: [],
    actions: [{ type: "ban", slot: 9, drafterId: "opponent", character: "Ahri" }],
    cursor: 0,
    events: [],
    attempts: [],
    lastReveal: null,
  };
  const state = submitForecast(session, { type: "ban", character: "Ahri" });
  const attempt = state.attempts[0];
  assert.equal(attempt.slot, 9);
  assert.equal(attempt.detailed.components.slot, 0);
});

test("session slot forecast scores full credit when the sequence position matches the actual slot", () => {
  const session = {
    gameNumber: 1,
    seriesId: "series",
    teams: ["coach", "opponent"],
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles: {},
    allGames: [],
    actions: [{ type: "ban", slot: 1, drafterId: "opponent", character: "Ahri" }],
    cursor: 0,
    events: [],
    attempts: [],
    lastReveal: null,
  };
  const state = submitForecast(session, { type: "ban", character: "Ahri" });
  assert.equal(state.attempts[0].detailed.components.slot, 1);
});

test("draft state AP/AD ratio uses the champion damageType, splitting hybrids evenly", () => {
  const championRoles = {
    Ahri: { roles: ["MID"], archetypes: ["ASSASSIN"], damageType: "AP" },
    Jinx: { roles: ["BOT"], archetypes: ["MARKSMAN"], damageType: "AD" },
    Ornn: { roles: ["TOP"], archetypes: ["TANK"], damageType: "HYBRID" },
  };
  const session = {
    gameNumber: 1,
    teams: ["coach", "opponent"],
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles,
    allGames: [],
    actions: [
      { type: "pick", side: "blue", slot: 1, drafterId: "opponent", character: "Ahri" },
      { type: "pick", side: "blue", slot: 3, drafterId: "opponent", character: "Jinx" },
      { type: "pick", side: "blue", slot: 5, drafterId: "opponent", character: "Ornn" },
    ],
    cursor: 3,
  };
  const state = calculateDraftState(session);
  assert.equal(state.composition.blue.apRatio, 0.5);
  assert.equal(state.composition.blue.adRatio, 0.5);
});
