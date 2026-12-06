import assert from "node:assert/strict";
import { test } from "node:test";
import { loadDataset } from "../src/data.mjs";
import { createSandboxServer } from "../src/server.mjs";
import { buildProfileSummary } from "../src/profile.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));
const expectedSeriesIds = [
  "2759614",
  "2759883",
  "2760297",
  "2748706",
  "2748710",
  "2748715",
  "2748721",
  "2748724",
];

test("multi-series fixture preserves the prior profile and held-out scenario contract", () => {
  assert.equal(dataset.profile.teamId, "53165");
  assert.equal(dataset.profile.teamName, "Karmine Corp");
  assert.deepEqual(dataset.profile.seriesIds, expectedSeriesIds);
  assert.equal(dataset.profile.seriesIds.includes(dataset.seriesId), false);
  assert.equal(dataset.metadata.scenarioExcluded, true);
  assert.equal(dataset.teams.length, 2);
  assert.ok(dataset.teams.includes(dataset.profile.teamId));
  assert.deepEqual(dataset.games.map((game) => game.number), [1, 2]);
  assert.equal(dataset.profile.games.length, 8);
  assert.ok(dataset.profile.games.every((game) => expectedSeriesIds.includes(game.seriesId)));
  assert.ok(dataset.profile.games.every((game) => game.winnerTeamId && game.patch && game.picks.length === 10));
  assert.ok(dataset.profile.games.every((game) => game.picks.every((pick) => ["blue", "red"].includes(pick.side))));
  assert.equal(dataset.profile.games.some((game) => game.seriesId === dataset.seriesId), false);

  for (const game of dataset.games) {
    assert.ok(game.actions.length > 0);
    assert.deepEqual(game.actions.map((action) => action.slot), game.actions.map((_, index) => index + 1));
    assert.ok(game.actions.every((action) => dataset.teams.includes(action.drafterId)));
  }
  assert.ok(dataset.profile.draftActions.every((action) => expectedSeriesIds.includes(action.seriesId)));
});

test("profile summaries provide three role-tagged picks and bans with deterministic ordering", () => {
  const first = buildProfileSummary(dataset.profile, dataset.championRoles, dataset.seriesId);
  const second = buildProfileSummary(dataset.profile, dataset.championRoles, dataset.seriesId);
  assert.deepEqual(first, second);
  assert.equal(first.profile.seriesIds.length, 8);
  assert.equal(first.summary.sampleCount, 80);
  assert.ok(first.summary.averageComfortShrinkage >= 0 && first.summary.averageComfortShrinkage <= 1);

  for (const role of ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]) {
    assert.equal(first.summary.picksByRole[role].length, 3);
    assert.equal(first.summary.bansByRole[role].length, 3);
    for (const pick of first.summary.picksByRole[role]) {
      assert.ok(dataset.championRoles[pick.character].roles.includes(role));
      assert.ok(pick.samples > 0 && pick.seriesCount > 0);
    }
    for (const ban of first.summary.bansByRole[role]) {
      assert.ok(dataset.championRoles[ban.character].roles.includes(role));
      assert.ok(ban.samples > 0 && ban.seriesCount > 0);
    }
  }
});

test("local profile endpoint returns profile aggregates without scenario actions", async () => {
  const server = createSandboxServer(dataset);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/profile`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.profile.teamName, "Karmine Corp");
    assert.equal(payload.metadata.scenarioExcluded, true);
    assert.equal("scenario" in payload, false);
    assert.equal("draftActions" in payload, false);
    assert.equal("games" in payload.profile, false);
    assert.equal(JSON.stringify(payload).includes(dataset.seriesId), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("equal champion sample counts use stable alphabetical tie-breaking", () => {
  const summary = buildProfileSummary({
    teamId: "team-1",
    teamName: "Example",
    seriesIds: ["s1", "s2", "s3"],
    draftActions: [
      { seriesId: "s1", type: "pick", character: "Zed" },
      { seriesId: "s2", type: "pick", character: "Azir" },
      { seriesId: "s3", type: "pick", character: "Ahri" },
    ],
  }, {
    Zed: { roles: ["MID"] },
    Azir: { roles: ["MID"] },
    Ahri: { roles: ["MID"] },
  }, "scenario");

  assert.deepEqual(summary.summary.picksByRole.MID.map((entry) => entry.character), ["Ahri", "Azir", "Zed"]);
  assert.equal(summary.summary.averageComfortShrinkage, 0.75);
});
