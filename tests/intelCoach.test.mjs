import test from "node:test";
import assert from "node:assert/strict";
import {
  sampleConfidence,
  sideGapTakeaway,
  draftPressureTakeaway,
} from "../public/intel-coach.mjs";

test("sampleConfidence tiers match thresholds", () => {
  assert.equal(sampleConfidence(0), "INSUFFICIENT");
  assert.equal(sampleConfidence(2), "INSUFFICIENT");
  assert.equal(sampleConfidence(3), "LOW");
  assert.equal(sampleConfidence(8), "MEDIUM");
  assert.equal(sampleConfidence(20), "HIGH");
});

test("sideGapTakeaway handles missing/null rate and small samples", () => {
  const missing = sideGapTakeaway({ bySide: { blue: { total: 1, rate: null }, red: { total: 2, rate: null } } });
  assert.equal(missing.confidence, "INSUFFICIENT");
  assert.match(missing.text, /at least 3 games/i);

  const small = sideGapTakeaway({
    bySide: {
      blue: { total: 4, rate: 0.75 },
      red: { total: 4, rate: 0.5 },
    },
  });
  assert.equal(small.confidence, "LOW");
  assert.match(small.text, /Blue side leads by 25 points/i);
  assert.match(small.text, /Small sample/i);
});

test("draftPressureTakeaway handles empty ban pressure and HEURISTIC label", () => {
  const empty = draftPressureTakeaway({ banPressureAgainst: [] });
  assert.equal(empty.label, "HEURISTIC");
  assert.equal(empty.confidence, "INSUFFICIENT");

  const top = draftPressureTakeaway({
    banPressureAgainst: [{ champion: "Orianna", games: 6, rate: 0.5 }],
  });
  assert.equal(top.label, "HEURISTIC");
  assert.equal(top.confidence, "LOW");
  assert.match(top.text, /Heuristic proxy, not a measured rate/i);
});
