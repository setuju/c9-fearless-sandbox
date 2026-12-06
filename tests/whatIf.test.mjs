import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeWhatIf } from "../src/historyAnalysis.mjs";

const championRoles = { champions: {
  Ahri: { roles: ["MID"], archetypes: ["MAGE"] },
  Orianna: { roles: ["MID"], archetypes: ["MAGE"] },
  Leona: { roles: ["SUPPORT"], archetypes: ["ENGAGE"] },
  Nautilus: { roles: ["SUPPORT"], archetypes: ["ENGAGE"] },
  Gnar: { roles: ["TOP"], archetypes: ["BRUISER"] },
} };

function fixture() {
  const actualGame = {
    gameId: "actual",
    gameNumber: 1,
    finished: true,
    sessionValid: true,
    outcomeVerified: true,
    winnerTeamId: "blue",
    picks: [
      { teamId: "blue", character: "Ahri", role: "MID", slot: 7 },
      { teamId: "blue", character: "Leona", role: "SUPPORT", slot: 9 },
      { teamId: "red", character: "Gnar", role: "TOP", slot: 1 },
    ],
  };
  const profileGames = Array.from({ length: 4 }, (_, index) => ({
    gameId: `profile-${index}`,
    finished: true,
    sessionValid: true,
    winnerTeamId: index === 2 ? "red" : "blue",
    picks: [
      { teamId: "blue", character: "Orianna", role: "MID", slot: 7 },
      { teamId: "blue", character: "Nautilus", role: "SUPPORT", slot: 9 },
      { teamId: "red", character: "Gnar", role: "TOP", slot: 1 },
    ],
  }));
  return { actualGame, profilesByTeam: new Map([["blue", profileGames]]) };
}

test("slot-aligned profile alternatives include empirical win rates and narratives", () => {
  const { actualGame, profilesByTeam } = fixture();
  const results = analyzeWhatIf(actualGame, championRoles, profilesByTeam);
  assert.ok(results.length >= 1);
  const mid = results.find((result) => result.role === "MID");
  assert.ok(mid);
  assert.deepEqual(mid.actual, { champion: "Ahri", won: true });
  assert.equal(mid.alternatives[0].champion, "Orianna");
  assert.equal(mid.alternatives[0].frequency, 4);
  assert.equal(mid.alternatives[0].winRateWhenChosen, 0.75);
  assert.equal(mid.alternatives[0].sampleSize, 4);
  assert.equal(mid.alternatives[0].source, "empirical");
  assert.match(mid.narrative, /descriptive association, not a counterfactual outcome/);
});

test("what-if returns empty when fewer than three historical team games exist", () => {
  const { actualGame } = fixture();
  assert.deepEqual(analyzeWhatIf(actualGame, championRoles, new Map()), []);
});

test("ambiguous or missing role slots are skipped without throwing", () => {
  const { actualGame, profilesByTeam } = fixture();
  actualGame.picks = [{ teamId: "blue", character: "Unknown Flex", slot: 7 }];
  assert.deepEqual(analyzeWhatIf(actualGame, championRoles, profilesByTeam), []);
});

test("missing champion-role metadata returns no what-if claims", () => {
  const { actualGame, profilesByTeam } = fixture();
  assert.deepEqual(analyzeWhatIf(actualGame, null, profilesByTeam), []);
});