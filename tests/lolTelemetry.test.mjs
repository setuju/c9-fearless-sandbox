import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCompositeTracks,
  buildFrames,
  buildTacticalBriefing,
  buildWhatWentWrong,
  coverageReport,
  dedupeAndSort,
  filterByIds,
  parseRecords,
  summarizeWhatWentWrong,
} from "../public/lol-telemetry.mjs";

function envelope({ seriesId, sequenceNumber, gameId = "g1", events = [] }) {
  return JSON.stringify({
    seriesId,
    occurredAt: `2025-01-25T17:${String(sequenceNumber).padStart(2, "0")}:00Z`,
    sequenceNumber,
    events,
  });
}

test("filterByIds keeps only the requested series", () => {
  const text = [envelope({ seriesId: "1", sequenceNumber: 1 }), envelope({ seriesId: "2", sequenceNumber: 2 })].join("\n");
  const { records } = parseRecords(text, "fixture");
  const kept = filterByIds(records, { matchId: "1" });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].seriesId, "1");
});

test("dedupeAndSort collapses duplicates and orders by sequence", () => {
  const text = [
    envelope({ seriesId: "1", sequenceNumber: 3 }),
    envelope({ seriesId: "1", sequenceNumber: 1 }),
    envelope({ seriesId: "1", sequenceNumber: 1 }),
  ].join("\n");
  const { records } = parseRecords(text, "fixture");
  const unique = dedupeAndSort(records);
  assert.deepEqual(unique.map((record) => record.sequenceNumber), [1, 3]);
});

test("parseRecords skips malformed lines with line numbers", () => {
  const text = [envelope({ seriesId: "1", sequenceNumber: 1 }), "{not json"].join("\n");
  const { records, skipped } = parseRecords(text, "fixture");
  assert.equal(records.length, 1);
  assert.equal(skipped.length, 1);
  assert.equal(skipped[0].lineNumber, 2);
});

function at(sequenceNumber) {
  return new Date(Date.UTC(2025, 0, 25, 17, 0, 0) + sequenceNumber * 1000).toISOString();
}

function stateLine({ sequenceNumber, gameId = "g1", players, events = [] }) {
  return JSON.stringify({
    seriesId: "1",
    occurredAt: at(sequenceNumber),
    sequenceNumber,
    events: players.map((player) => ({
      type: "player-state-updated",
      actor: {
        type: "player",
        id: player.id,
        state: {
          id: player.id,
          side: player.side,
          name: player.id,
          game: { alive: player.alive, money: player.money, position: player.position },
        },
      },
      target: { type: "game", state: { id: gameId, sequenceNumber: 1 } },
    })).concat(events),
  });
}

function framesFrom(lines) {
  const { records } = parseRecords(lines.join("\n"), "fixture");
  return buildFrames(dedupeAndSort(records));
}

test("buildFrames carries player state forward between updates", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true, money: 500, position: { x: 100, y: 200 } }] }),
    stateLine({ sequenceNumber: 2, players: [{ id: "p2", side: "red", alive: true, money: 300, position: { x: 900, y: 900 } }] }),
  ]);
  const p1 = frames[1].players.find((player) => player.id === "p1");
  assert.equal(p1.money, 500);
  assert.deepEqual(p1.position, { x: 100, y: 200 });
  assert.equal(p1.positionObserved, false);
});

test("buildCompositeTracks merges stationary points into one dwell node", () => {
  const frames = framesFrom([1, 2, 3, 4, 5].map((sequenceNumber) => stateLine({
    sequenceNumber,
    players: [{ id: "p1", side: "blue", alive: true, money: 0, position: sequenceNumber < 5 ? { x: 100, y: 100 } : { x: 5000, y: 5000 } }],
  })));
  const { nodes, polylines } = buildCompositeTracks(frames, 150, 3);
  assert.equal(nodes.length, 2);
  assert.deepEqual(
    { startSeq: nodes[0].startSeq, endSeq: nodes[0].endSeq, count: nodes[0].count, dwell: nodes[0].dwell },
    { startSeq: 1, endSeq: 4, count: 4, dwell: true },
  );
  assert.deepEqual(
    { startSeq: nodes[1].startSeq, endSeq: nodes[1].endSeq, count: nodes[1].count, dwell: nodes[1].dwell },
    { startSeq: 5, endSeq: 5, count: 1, dwell: false },
  );
  assert.equal(polylines.length, 1);
  assert.equal(polylines[0].points.length, 2);
});

test("buildCompositeTracks splits a stationary run when alive state changes", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } }] }),
    stateLine({ sequenceNumber: 2, players: [{ id: "p1", side: "blue", alive: false, position: { x: 100, y: 100 } }] }),
  ]);
  const { nodes } = buildCompositeTracks(frames);
  assert.equal(nodes.length, 2);
  assert.deepEqual(nodes.map((node) => node.alive), [true, false]);
});

test("buildCompositeTracks connects moving points in sequence order", () => {
  const frames = framesFrom([0, 1000, 2000].map((x, index) => stateLine({
    sequenceNumber: index + 1,
    players: [{ id: "p1", side: "red", alive: true, position: { x, y: 0 } }],
  })));
  const { nodes, polylines } = buildCompositeTracks(frames);
  assert.equal(nodes.length, 3);
  assert.deepEqual(nodes.map((node) => node.startSeq), [1, 2, 3]);
  assert.deepEqual(polylines[0].points.map((point) => point.x), [0, 1000, 2000]);
});

test("buildCompositeTracks skips records without coordinates instead of treating them as zero", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true }] }),
    stateLine({ sequenceNumber: 2, players: [{ id: "p1", side: "blue", alive: true, position: { x: 300, y: 300 } }] }),
  ]);
  const { nodes } = buildCompositeTracks(frames);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].startSeq, 2);
  assert.equal(nodes[0].x, 300);
});

test("coverageReport flags sequence gaps and early sparse coordinates", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true }] }),
    stateLine({ sequenceNumber: 2, players: [{ id: "p1", side: "blue", alive: true }] }),
    stateLine({ sequenceNumber: 5, players: [{ id: "p1", side: "blue", alive: true, position: { x: 10, y: 10 } }] }),
  ]);
  const report = coverageReport(frames);
  assert.deepEqual(report.sequenceGaps, [{ gameId: "g1", afterSequence: 2, beforeSequence: 5, missing: 2 }]);
  assert.equal(report.framesWithoutCoords, 2);
  assert.equal(report.sparseWarning.framesWithoutCoordinates, 2);
  assert.equal(report.sparseWarning.sequenceLimit, 23);
  assert.equal(report.coordinateCoveragePct, 33.3);
});

test("coverageReport raises no sparse warning when early frames have coordinates", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true, position: { x: 1, y: 1 } }] }),
  ]);
  const report = coverageReport(frames);
  assert.equal(report.sparseWarning, null);
  assert.equal(report.missingCoords, 0);
});

test("multi-game telemetry stays separated and produces briefing and post-mortem output", () => {
  const lines = [
    stateLine({ sequenceNumber: 1, gameId: "g1", players: [{ id: "b1", side: "blue", alive: true, money: 500, position: { x: 100, y: 100 } }] }),
    stateLine({ sequenceNumber: 2, gameId: "g2", players: [{ id: "r1", side: "red", alive: true, money: 700, position: { x: 9000, y: 9000 } }] }),
  ];
  const { records } = parseRecords(lines.join("\n"), "multi-game.jsonl");
  const grouped = Map.groupBy(dedupeAndSort(records), (record) => record.gameId);
  assert.deepEqual([...grouped.keys()].sort(), ["g1", "g2"]);
  for (const gameRecords of grouped.values()) {
    const frames = buildFrames(gameRecords);
    assert.ok(buildTacticalBriefing(frames).checkpoints.length > 0);
    assert.ok(Array.isArray(buildWhatWentWrong(frames).issues));
  }
});

test("post-mortem reports explicit missing-field diagnostics", () => {
  const frames = framesFrom([stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true }] })]);
  const issues = buildWhatWentWrong(frames).issues;
  assert.ok(issues.some((issue) => issue.ruleId === "missing-coordinates" && issue.fallbackReason));
  assert.ok(issues.some((issue) => issue.ruleId === "missing-economy-snapshots" && issue.fallbackReason));
});

function killEvent(killerSide, victimId, victimSide) {
  return {
    type: "killed-player",
    actor: { type: "team", state: { side: killerSide } },
    target: { type: "player", id: victimId, state: { id: victimId, side: victimSide } },
  };
}

function destroyedEvent(side, structure) {
  return { type: "building-destroyed", actor: { type: "team", state: { side } }, target: { type: "tower", id: structure } };
}

function pickEvent(side, name, type = "picked-character") {
  return { type, actor: { type: "team", state: { side } }, target: { type: "character", state: { name } } };
}

function deathFrames(allyPosition) {
  return framesFrom([
    stateLine({ sequenceNumber: 1, players: [
      { id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } },
      { id: "p2", side: "blue", alive: true, position: allyPosition },
      { id: "p3", side: "red", alive: true, position: { x: 120, y: 120 } },
    ] }),
    stateLine({ sequenceNumber: 2, players: [
      { id: "p1", side: "blue", alive: false, position: { x: 100, y: 100 } },
      { id: "p2", side: "blue", alive: true, position: allyPosition },
      { id: "p3", side: "red", alive: true, position: { x: 120, y: 120 } },
    ], events: [killEvent("red", "p1", "blue")] }),
  ]);
}

test("buildWhatWentWrong flags an isolated death with the nearest-ally metric", () => {
  const { issues } = buildWhatWentWrong(deathFrames({ x: 9000, y: 9000 }));
  const deaths = issues.filter((issue) => issue.ruleId === "isolated-death");
  assert.equal(deaths.length, 1);
  assert.equal(deaths[0].playerId, "p1");
  assert.equal(deaths[0].sequenceNumber, 2);
  assert.equal(deaths[0].metric.name, "nearestAllyDistance");
  assert.equal(deaths[0].threshold.name, "isolatedDeathDistance");
  assert.equal(deaths[0].threshold.value, 4000);
  assert.ok(deaths[0].metric.value > 4000);
});

test("buildWhatWentWrong does not flag a death with an ally within the threshold", () => {
  const { issues } = buildWhatWentWrong(deathFrames({ x: 200, y: 200 }));
  assert.equal(issues.filter((issue) => issue.ruleId === "isolated-death").length, 0);
});

test("buildWhatWentWrong flags a structure lost while ahead in alive count", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [
      { id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } },
      { id: "p2", side: "blue", alive: true, position: { x: 200, y: 200 } },
      { id: "p3", side: "red", alive: true, position: { x: 300, y: 300 } },
    ], events: [destroyedEvent("red", "blue-tower-1")] }),
  ]);
  const { issues } = buildWhatWentWrong(frames);
  const losses = issues.filter((issue) => issue.ruleId === "structure-loss-while-ahead");
  assert.equal(losses.length, 1);
  assert.equal(losses[0].side, "blue");
  assert.equal(losses[0].structure, "blue-tower-1");
  assert.equal(losses[0].metric.name, "aliveAdvantage");
  assert.equal(losses[0].metric.value, 1);
  assert.equal(losses[0].threshold.value, 1);
});

test("buildWhatWentWrong does not flag a structure lost while behind in alive count", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [
      { id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } },
      { id: "p2", side: "blue", alive: false, position: { x: 200, y: 200 } },
      { id: "p3", side: "red", alive: true, position: { x: 300, y: 300 } },
      { id: "p4", side: "red", alive: true, position: { x: 400, y: 400 } },
    ], events: [destroyedEvent("blue", "blue-tower-1")] }),
  ]);
  const { issues } = buildWhatWentWrong(frames);
  assert.equal(issues.filter((issue) => issue.ruleId === "structure-loss-while-ahead").length, 0);
});

test("buildWhatWentWrong flags unspent gold while alive above the threshold", () => {
  const frames = framesFrom([1, 2, 3].map((sequenceNumber, index) => stateLine({
    sequenceNumber,
    players: [{ id: "p1", side: "blue", alive: true, money: [1500, 1200, 400][index], position: { x: 100, y: 100 } }],
  })));
  const { issues } = buildWhatWentWrong(frames);
  const unspent = issues.filter((issue) => issue.ruleId === "unspent-gold-while-alive");
  assert.equal(unspent.length, 1);
  assert.equal(unspent[0].playerId, "p1");
  assert.equal(unspent[0].metric.name, "maxUnspentGold");
  assert.equal(unspent[0].metric.value, 1500);
  assert.equal(unspent[0].threshold.value, 1000);
  assert.match(unspent[0].label, /2 frame\(s\)/);
});

test("buildWhatWentWrong ignores gold below the unspent threshold", () => {
  const frames = framesFrom([1, 2].map((sequenceNumber) => stateLine({
    sequenceNumber,
    players: [{ id: "p1", side: "blue", alive: true, money: 500, position: { x: 100, y: 100 } }],
  })));
  const { issues } = buildWhatWentWrong(frames);
  assert.equal(issues.filter((issue) => issue.ruleId === "unspent-gold-while-alive").length, 0);
});

test("buildWhatWentWrong reports sequence gaps and the sparse early-coverage warning", () => {
  const frames = framesFrom([
    stateLine({ sequenceNumber: 1, players: [{ id: "p1", side: "blue", alive: true }] }),
    stateLine({ sequenceNumber: 4, players: [{ id: "p1", side: "blue", alive: true }] }),
  ]);
  const { issues } = buildWhatWentWrong(frames);
  const gap = issues.find((issue) => issue.ruleId === "sequence-gap");
  assert.equal(gap.sequenceNumber, 4);
  assert.equal(gap.metric.name, "missingSequences");
  assert.equal(gap.metric.value, 2);
  const sparse = issues.find((issue) => issue.ruleId === "coverage-sparse-early");
  assert.equal(sparse.sequenceNumber, null);
  assert.equal(sparse.metric.name, "framesWithoutCoordinates");
  assert.equal(sparse.metric.value, 2);
  assert.equal(sparse.threshold.value, 23);
});

test("buildWhatWentWrong returns no issues for a clean, fully positioned log", () => {
  const frames = framesFrom([1, 2, 3].map((sequenceNumber) => stateLine({
    sequenceNumber,
    players: [{ id: "p1", side: "blue", alive: true, money: 100, position: { x: 100, y: 100 } }],
  })));
  assert.deepEqual(buildWhatWentWrong(frames).issues, []);
});

test("buildTacticalBriefing reports draft tags and structure counts from rule inputs", () => {
  const frames = framesFrom([
    stateLine({
      sequenceNumber: 1,
      players: [{ id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } }],
      events: [pickEvent("blue", "Ahri"), pickEvent("red", "Jinx"), pickEvent("red", "Zed", "banned-character")],
    }),
    stateLine({
      sequenceNumber: 2,
      players: [{ id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } }],
      events: [destroyedEvent("red", "blue-tower-1")],
    }),
  ]);
  const briefing = buildTacticalBriefing(frames);
  assert.equal(briefing.source, "rule-based");
  assert.deepEqual(briefing.draft.pick.blue, ["Ahri"]);
  assert.deepEqual(briefing.draft.pick.red, ["Jinx"]);
  assert.deepEqual(briefing.draft.ban.red, ["Zed"]);
  assert.equal(briefing.structuresLost.blue, 1);
  assert.equal(briefing.structuresLost.red, 0);
});

test("buildTacticalBriefing reports dominant map sectors per side from observed positions", () => {
  const frames = framesFrom([1, 2].map((sequenceNumber) => stateLine({
    sequenceNumber,
    players: [
      { id: "p1", side: "blue", alive: true, position: { x: 100, y: 100 } },
      { id: "p2", side: "red", alive: true, position: { x: 14000, y: 14000 } },
    ],
  })));
  const briefing = buildTacticalBriefing(frames);
  assert.deepEqual(briefing.dominantSectors, [
    { side: "blue", sector: "south-west", sampleShare: 1, observedSamples: 2 },
    { side: "red", sector: "north-east", sampleShare: 1, observedSamples: 2 },
  ]);
});

test("summarizeWhatWentWrong excludes sequence-gap, groups repeated findings, and caps visible cards", () => {
  const issues = [
    { ruleId: "sequence-gap", sequenceNumber: 5, metric: { name: "missingSequences", value: 2 }, label: "gap 1" },
    { ruleId: "sequence-gap", sequenceNumber: 12, metric: { name: "missingSequences", value: 4 }, label: "gap 2" },
    { ruleId: "isolated-death", side: "blue", playerId: "p1", metric: { name: "nearestAllyDistance", value: 4500 }, label: "death 1" },
    { ruleId: "isolated-death", side: "blue", playerId: "p2", metric: { name: "nearestAllyDistance", value: 5200 }, label: "death 2" },
    { ruleId: "structure-loss-while-ahead", side: "red", metric: { name: "aliveAdvantage", value: 2 }, label: "tower 1" },
    { ruleId: "unspent-gold-while-alive", side: "blue", playerId: "p1", metric: { name: "maxUnspentGold", value: 1400 }, label: "gold 1" },
    { ruleId: "unspent-gold-while-alive", side: "red", playerId: "p6", metric: { name: "maxUnspentGold", value: 1800 }, label: "gold 2" },
    { ruleId: "missing-coordinates", metric: { name: "framesWithoutCoordinates", value: 3 }, label: "missing coords" },
    { ruleId: "coverage-sparse-early", metric: { name: "framesWithoutCoordinates", value: 2 }, label: "sparse early" },
  ];
  const summary = summarizeWhatWentWrong({ issues }, { limit: 3 });
  assert.equal(summary.sequenceGapCount, 2);
  assert.equal(summary.totalRawIssues, 7);
  assert.equal(summary.groupedIssues.length, 6);
  assert.equal(summary.visibleIssues.length, 3);
  assert.equal(summary.hiddenCount, 3);
  assert.equal(summary.groupedIssues.some((item) => item.ruleId === "sequence-gap"), false);
  const blueDeaths = summary.groupedIssues.find((item) => item.ruleId === "isolated-death" && item.side === "blue");
  assert.equal(blueDeaths.count, 2);
  assert.equal(blueDeaths.maxMetricValue, 5200);
});
