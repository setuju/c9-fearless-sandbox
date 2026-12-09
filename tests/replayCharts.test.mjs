import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGridReplayGames, buildUploadedReplay } from "../public/history-upload.mjs";
import {
  buildGoldDeltaPoints,
  buildWinProbabilityPoints,
  buildObjectiveTradeData,
  renderGoldDeltaSvg,
  renderObjectiveTradeSvg,
  winProbabilityFromGoldDiff,
} from "../public/replay-charts.mjs";

test("gold delta filters small swings, retains objective observations, and spans the full game", () => {
  const snapshots = [
    { timeSec: 0, blueGold: 500, redGold: 400 },
    { timeSec: 60, blueGold: 1200, redGold: 900 },
    { timeSec: 120, blueGold: 3500, redGold: 1400 },
    { timeSec: 180, blueGold: 4200, redGold: 1900 },
    { timeSec: 360, blueGold: 7800, redGold: 3000 },
    { timeSec: 901, blueGold: 20000, redGold: 18000 },
    { timeSec: 420, blueGold: Number.NaN, redGold: 4000 },
    { timeSec: 480, blueGold: null, redGold: 4000 },
  ];
  const points = buildGoldDeltaPoints(snapshots, [
    { kind: "objective", type: "player-completed-slayDragon", side: "blue", timeSec: 180 },
  ]);

  assert.deepEqual(points.map(({ timeSec, goldDelta }) => [timeSec, goldDelta]), [
    [0, 100],
    [120, 2100],
    [180, 2300],
    [360, 4800],
    [901, 2000],
  ]);
});

test("gold curve reports insufficient data instead of treating player net worth as team gold", () => {
  assert.deepEqual(buildGoldDeltaPoints([], []), []);
  assert.deepEqual(buildGoldDeltaPoints([{ timeSec: 60, blueGold: 1000, redGold: 900 }], []), []);
  assert.deepEqual(buildGoldDeltaPoints([
    { timeSec: 0, blueGold: 1000, redGold: 900 },
    { timeSec: 60, blueGold: 1200, redGold: 1000 },
  ], []), [
    { timeSec: 0, blueGold: 1000, redGold: 900, goldDelta: 100 },
    { timeSec: 60, blueGold: 1200, redGold: 1000, goldDelta: 200 },
  ]);
  assert.equal(renderGoldDeltaSvg([]), null);
});

test("objective matrix counts only observed Drake, Grub, and Herald events with known sides", () => {
  const result = buildObjectiveTradeData([
    { kind: "objective", type: "player-completed-slayDragon", side: "blue" },
    { kind: "objective", type: "player-completed-slayElderDragon", side: "red" },
    { kind: "objective", type: "player-completed-slayVoidgrub", side: "blue" },
    { kind: "objective", type: "player-completed-slayRiftHerald", side: "red" },
    { kind: "objective", type: "player-completed-slayBaron", side: "blue" },
    { kind: "objective", type: "player-completed-slayDragon", side: null },
    { kind: "combat", type: "player-killed-player", side: "blue" },
  ]);

  assert.deepEqual(result.categories, [
    { key: "drakes", label: "Drakes", blue: 1, red: 1 },
    { key: "grubs", label: "Grubs", blue: 1, red: 0 },
    { key: "heralds", label: "Heralds", blue: 0, red: 1 },
  ]);
  assert.equal(result.observedObjectiveCount, 5);
  assert.equal(result.unattributedObjectiveCount, 1);
  assert.equal(renderObjectiveTradeSvg(result).includes("Drakes"), true);
});

test("SVG charts are responsive, accessible, and generated from numeric or fixed chart labels", () => {
  const gold = renderGoldDeltaSvg([
    { timeSec: 0, blueGold: 500, redGold: 400, goldDelta: 100 },
    { timeSec: 600, blueGold: 12000, redGold: 9000, goldDelta: 3000 },
  ], [
    { kind: "objective", type: "player-completed-slayDragon", timeSec: 1200 },
    { kind: "objective", type: "player-completed-slayBaron", timeSec: 1800 },
  ]);
  const objectives = renderObjectiveTradeSvg(buildObjectiveTradeData([
    { kind: "objective", type: "player-completed-slayDragon", side: "blue" },
  ]));

  assert.match(gold, /viewBox="0 0 720 320"/);
  assert.match(gold, /role="img"/);
  assert.match(gold, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(gold, /class="chart-time-tick"/);
  assert.match(gold, /<title>Full-Game Gold Delta<\/title>/);
  assert.match(gold, /class="gold-chart-objective-marker"/);
  assert.match(gold, /<title>Drake objective · 20 min<\/title>/);
  assert.match(gold, /<title>Baron objective · 30 min<\/title>/);
  assert.match(gold, /class="chart-time-tick"><line x1="648\.00"/);
  assert.match(gold, /class="win-probability-line"/);
  assert.match(gold, /Win Probability \(heuristic\)/);
  assert.match(gold, /class="chart-probability-tick"/);
  assert.match(objectives, /viewBox="0 0 720 320"/);
  assert.match(objectives, /role="img"/);
  assert.doesNotMatch(`${gold}${objectives}`, /<script|onload=/i);
});

test("win probability curve applies the specified logistic heuristic on its own 0–100 scale", () => {
  assert.equal(winProbabilityFromGoldDiff(0), 50);
  assert.ok(Math.abs(winProbabilityFromGoldDiff(4000) - 73.105857863) < 0.000001);
  assert.ok(Math.abs(winProbabilityFromGoldDiff(-4000) - 26.894142137) < 0.000001);

  const curve = buildWinProbabilityPoints([
    { timeSec: 0, goldDelta: 0 },
    { timeSec: 60, goldDelta: 4000 },
  ]);
  assert.equal(curve.length, 9);
  assert.equal(curve[0].probability, 50);
  assert.equal(curve.at(-1).probability, winProbabilityFromGoldDiff(4000));
  assert.ok(curve.every((point) => point.probability >= 0 && point.probability <= 100));
});

test("uploaded replay keeps only compact gold from complete simultaneous team aggregates", () => {
  const envelopes = [
    { events: [{
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{ id: "chart-game", sequenceNumber: 1, clock: { currentSeconds: 360 }, teams: [
        { side: "blue", totalMoneyEarned: 26000 }, { side: "red", totalMoneyEarned: 25000 },
      ] }] },
    }] },
    { events: [{
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{ id: "chart-game", sequenceNumber: 1, clock: { currentSeconds: 600 }, teams: [
        { side: "blue", totalMoneyEarned: 46000 }, { side: "red", totalMoneyEarned: 43500 },
      ] }] },
    }] },
    { events: [{
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{ id: "chart-game", sequenceNumber: 1, clock: { currentSeconds: 720 }, teams: [
        { side: "blue", totalMoneyEarned: 50000 }, { side: "red", totalMoneyEarned: null },
      ] }] },
    }] },
  ];
  const [game] = buildGridReplayGames(envelopes);
  const payload = buildUploadedReplay(game);

  assert.deepEqual(payload.goldSnapshots, [
    { timeSec: 360, blueGold: 26000, redGold: 25000 },
    { timeSec: 600, blueGold: 46000, redGold: 43500 },
  ]);
  assert.match(payload.goldSnapshotSource, /unverified feed/i);
  assert.equal(JSON.stringify(payload).includes("totalMoneyEarned"), false);
});