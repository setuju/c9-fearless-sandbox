import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { getChampionRecommendedItemIds, getItemData, refreshItems } from "../src/items.mjs";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function jsonResponse(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

test("a failed Data Dragon item fetch is not cached permanently", async () => {
  const itemData = {
    "3033": {
      name: "Mortal Reminder",
      gold: { total: 3000, base: 1200, purchasable: true },
      maps: { 11: true },
      tags: ["Damage"],
      stats: {},
      description: "Grievous Wounds",
      from: [],
      into: [],
    },
  };
  let itemAttempts = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith("/api/versions.json")) return jsonResponse(["14.1.1"]);
    if (url.endsWith("/item.json")) {
      itemAttempts += 1;
      if (itemAttempts === 1) return jsonResponse({}, false, 503);
      return jsonResponse({ data: itemData });
    }
    if (url.endsWith("/championFull.json")) return jsonResponse({ data: {} });
    return jsonResponse({}, false, 404);
  };

  const first = await refreshItems();
  assert.equal(first.itemCatalogAvailable, false);

  const second = await getItemData();
  assert.equal(second.itemCatalogAvailable, true);
  assert.equal(second.items["3033"].name, "Mortal Reminder");
  assert.equal(itemAttempts, 2);
});

test("a failed championFull fetch is retried instead of staying cached", async () => {
  const itemData = {
    "3033": {
      name: "Mortal Reminder",
      gold: { total: 3000, base: 1200, purchasable: true },
      maps: { 11: true },
      tags: ["Damage"],
      stats: {},
      description: "Grievous Wounds",
      from: [],
      into: [],
    },
  };
  const championFull = {
    Aatrox: { id: "Aatrox", name: "Aatrox", recommended: [{ blocks: [{ items: [{ id: 3033 }] }] }] },
  };
  let championAttempts = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith("/api/versions.json")) return jsonResponse(["14.1.1"]);
    if (url.endsWith("/item.json")) return jsonResponse({ data: itemData });
    if (url.endsWith("/championFull.json")) {
      championAttempts += 1;
      if (championAttempts === 1) return jsonResponse({}, false, 503);
      return jsonResponse({ data: championFull });
    }
    return jsonResponse({}, false, 404);
  };

  const first = await refreshItems();
  assert.equal(first.championFullAvailable, false);

  assert.deepEqual(await getChampionRecommendedItemIds("Aatrox"), ["3033"]);
  assert.equal(championAttempts, 2);
});
