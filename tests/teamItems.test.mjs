import assert from "node:assert/strict";
import { test } from "node:test";
import apiFunction from "../api/[...route].mjs";
import { loadDataset } from "../src/data.mjs";
import { refreshCatalog } from "../src/champions.mjs";
import { refreshItems } from "../src/items.mjs";
import { handleApiRequest } from "../src/api.mjs";
import { buildTeamItems } from "../src/teamItems.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function fakeItems() {
  const data = {};
  for (const id of ["6655", "3135", "3033", "3036", "3071", "3157", "3026", "3190", "3107", "3001", "3109", "3222", "3047", "3111", "3009", "3020"]) {
    data[id] = {
      name: `Item ${id}`,
      description: "",
      plaintext: "",
      maps: { "11": true },
      gold: { total: 3000, base: 500, purchasable: true },
      tags: ["Damage", "PhysicalDamage", "AttackSpeed", "CriticalStrike", "LifeSteal", "MagicPenetration", "AbilityHaste", "Armor", "Health"],
      stats: { FlatMagicDamageMod: 80, FlatArmor: 20, FlatHPPoolMod: 300 },
      from: ["1001"],
    };
  }
  return { data };
}

test("team items returns five role rows and only uses already revealed picks", async () => {
  const originalFetch = globalThis.fetch;
  const championData = {};
  for (const name of Object.keys(dataset.championRoles)) {
    const id = name.replace(/[^a-z0-9]/gi, "");
    championData[id] = { id, name };
  }
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/versions.json")) return new Response(JSON.stringify(["16.23.1"]));
    if (url.endsWith("/data/en_US/item.json")) return new Response(JSON.stringify(fakeItems()));
    if (url.endsWith("/data/en_US/championFull.json")) return new Response(JSON.stringify({ data: {} }));
    if (url.endsWith("/data/en_US/champion.json")) return new Response(JSON.stringify({ data: championData }));
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  try {
    await Promise.all([refreshItems(), refreshCatalog()]);
    const sessionResponse = await apiFunction.fetch(post("https://example.test/api/sessions", { gameNumber: 1 }));
    const session = await sessionResponse.json();
    const emptyResponse = await apiFunction.fetch(new Request(
      `https://example.test/api/team-items?sessionId=${encodeURIComponent(session.sessionId)}`,
    ));
    const emptyPayload = await emptyResponse.json();
    assert.equal(emptyPayload.coach.roles.length, 5);
    assert.equal(emptyPayload.opponent.roles.length, 5);
    assert.equal(emptyPayload.teamItemsReady, false);
    assert.ok(emptyPayload.coach.roles.every((row) => row.status === "awaiting-pick"));
    assert.ok(emptyPayload.opponent.roles.every((row) => row.status === "awaiting-pick"));
    let updated = session;
    let visibleOpponentPicks = 0;
    while (visibleOpponentPicks < 2) {
      const current = dataset.games[0].actions.find((action) => action.slot === updated.turn.slot);
      assert.ok(current);
      const response = await apiFunction.fetch(post("https://example.test/api/forecast", {
        sessionId: updated.sessionId,
        type: current.type,
        character: current.character,
      }));
      updated = await response.json();
      visibleOpponentPicks = updated.events.filter((event) => event.side === "opponent" && event.type === "pick").length;
    }
    const unrevealed = dataset.games[0].actions.find((action) => action.slot === updated.turn.slot);
    assert.ok(unrevealed);

    const response = await apiFunction.fetch(new Request(
      `https://example.test/api/team-items?sessionId=${encodeURIComponent(updated.sessionId)}`,
    ));
    assert.equal(response.status, 200);
    const payload = await response.json();
    const localResult = await handleApiRequest(
      "GET",
      "/api/team-items",
      {},
      dataset,
      { sessionId: updated.sessionId },
    );
    assert.equal(localResult.status, 200);
    assert.deepEqual(localResult.payload, payload);
    assert.equal(payload.coach.roles.length, 5);
    assert.equal(payload.opponent.roles.length, 5);
    assert.ok(payload.coach.roles.some((row) => row.champion));
    assert.equal(payload.opponent.roles.filter((row) => row.champion).length, 2);
    assert.equal(payload.opponent.roles.filter((row) => row.status === "awaiting-pick").length, 3);
    assert.equal(payload.teamItemsReady, true);
    assert.equal(JSON.stringify(payload).includes(unrevealed.character), false);
    assert.equal(payload.dataLimitations.historicalItemWinRates, "not available from this fixture");

    while (!updated.finished) {
      const current = dataset.games[0].actions.find((action) => action.slot === updated.turn.slot);
      assert.ok(current);
      const response = await apiFunction.fetch(post("https://example.test/api/forecast", {
        sessionId: updated.sessionId,
        type: current.type,
        character: current.character,
      }));
      updated = await response.json();
    }
    const completedResponse = await apiFunction.fetch(new Request(
      `https://example.test/api/team-items?sessionId=${encodeURIComponent(updated.sessionId)}`,
    ));
    const completedPayload = await completedResponse.json();
    assert.equal(completedPayload.teamItemsReady, true);
    assert.equal(completedPayload.coach.roles.filter((row) => row.champion).length, 5);
    assert.equal(completedPayload.opponent.roles.filter((row) => row.champion).length, 5);
    assert.ok(
      [...completedPayload.coach.roles, ...completedPayload.opponent.roles].every((row) => row.coreItems.length > 0),
      JSON.stringify([...completedPayload.coach.roles, ...completedPayload.opponent.roles].map((row) => ({ champion: row.champion, coreItems: row.coreItems }))),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("flex pick does not displace a pure pick from its only role", async () => {
  const championRoles = {
    Poppy: { roles: ["TOP", "JUNGLE"], threatTags: [], laneOpponentSoftCounters: [], laneOpponentHardCounters: [], recommendedCoreItems: [] },
    Gnar: { roles: ["TOP"], threatTags: [], laneOpponentSoftCounters: [], laneOpponentHardCounters: [], recommendedCoreItems: [] },
  };
  const session = {
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles,
    cursor: 2,
    actions: [
      { type: "pick", slot: 1, drafterId: "coach", character: "Poppy" },
      { type: "pick", slot: 2, drafterId: "coach", character: "Gnar" },
    ],
  };
  const payload = await buildTeamItems({ profile: {} }, session, { items: {}, itemCatalogAvailable: false, version: null });
  const byRole = Object.fromEntries(payload.coach.roles.map((row) => [row.role, row.champion]));
  assert.equal(byRole.TOP, "Gnar");
  assert.equal(byRole.JUNGLE, "Poppy");
});

test("unplaceable flex pick does not drop a pure pick during role assignment", async () => {
  const championRoles = {
    Poppy: { roles: ["TOP", "JUNGLE"], threatTags: [], laneOpponentSoftCounters: [], laneOpponentHardCounters: [], recommendedCoreItems: [] },
    Gnar: { roles: ["TOP"], threatTags: [], laneOpponentSoftCounters: [], laneOpponentHardCounters: [], recommendedCoreItems: [] },
    Maokai: { roles: ["JUNGLE"], threatTags: [], laneOpponentSoftCounters: [], laneOpponentHardCounters: [], recommendedCoreItems: [] },
  };
  const session = {
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles,
    cursor: 3,
    actions: [
      { type: "pick", slot: 1, drafterId: "coach", character: "Poppy" },
      { type: "pick", slot: 2, drafterId: "coach", character: "Gnar" },
      { type: "pick", slot: 3, drafterId: "coach", character: "Maokai" },
    ],
  };
  const payload = await buildTeamItems({ profile: {} }, session, { items: {}, itemCatalogAvailable: false, version: null });
  const byRole = Object.fromEntries(payload.coach.roles.map((row) => [row.role, row.champion]));
  assert.equal(byRole.TOP, "Gnar");
  assert.equal(byRole.JUNGLE, "Maokai");
});

test("opponent revealed flag follows the input and defaults to true", async () => {
  const session = {
    coachTeamId: "coach",
    hiddenTeamId: "opponent",
    championRoles: {},
    cursor: 0,
    actions: [],
  };
  const itemData = { items: {}, itemCatalogAvailable: false, version: null };
  const defaulted = await buildTeamItems({ profile: {} }, session, itemData);
  assert.equal(defaulted.opponent.revealed, true);
  const hidden = await buildTeamItems({ profile: {} }, session, itemData, { revealed: false });
  assert.equal(hidden.opponent.revealed, false);
});