import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGridReplayGames, buildUploadedReplay } from "../public/history-upload.mjs";
import { buildGoldDeltaPoints } from "../public/replay-charts.mjs";

test("full-game chart data retains synchronized gold snapshots after 15 minutes", () => {
  const envelopes = [
    { events: [{
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{ id: "full-game-chart", sequenceNumber: 1, clock: { currentSeconds: 300 }, teams: [
        { side: "blue", totalMoneyEarned: 12000 }, { side: "red", totalMoneyEarned: 11500 },
      ] }] },
    }] },
    { events: [{
      type: "team-picked-character",
      includesFullState: true,
      seriesState: { games: [{ id: "full-game-chart", sequenceNumber: 1, clock: { currentSeconds: 1500 }, teams: [
        { side: "blue", totalMoneyEarned: 48000 }, { side: "red", totalMoneyEarned: 45500 },
      ] }] },
    }] },
  ];
  const [game] = buildGridReplayGames(envelopes);
  const payload = buildUploadedReplay(game);
  const points = buildGoldDeltaPoints(payload.goldSnapshots, payload.timeline);

  assert.ok(payload.goldSnapshots.some((snapshot) => snapshot.timeSec > 15 * 60));
  assert.ok(points.some((point) => point.timeSec > 15 * 60));
});