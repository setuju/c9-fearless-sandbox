import assert from "node:assert/strict";
import { test } from "node:test";
import { FALLBACK_DATA_DRAGON_VERSION, getItemData } from "../src/items.mjs";

test("item catalog falls back to the hardcoded Data Dragon version when the version feed is unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith("/api/versions.json")) return new Response("unavailable", { status: 503 });
    if (url.endsWith("/data/en_US/item.json")) {
      return new Response(JSON.stringify({ data: {
        "1029": {
          name: "Cloth Armor",
          description: "<mainText><stats><attention>15</attention> Armor</stats><br><br></mainText>",
          maps: { "11": true },
          gold: { total: 300, base: 300, purchasable: true },
          tags: ["Armor"],
          stats: {},
        },
      } }));
    }
    if (url.endsWith("/data/en_US/championFull.json")) return new Response(JSON.stringify({ data: {} }));
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  try {
    const catalog = await getItemData();
    assert.equal(FALLBACK_DATA_DRAGON_VERSION, "16.23.1");
    assert.deepEqual(requestedUrls, [
      "https://ddragon.leagueoflegends.com/api/versions.json",
      "https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/item.json",
      "https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/championFull.json",
    ]);
    assert.equal(catalog.version, "16.23.1");
    assert.equal(catalog.itemCatalogAvailable, true);
    assert.equal(catalog.items["1029"].iconUrl, "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/1029.png");
    assert.equal(catalog.items["1029"].descriptionHtml, '<span class="item-stats"><span class="item-attention">15</span> Armor</span>');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
