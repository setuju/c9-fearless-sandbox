import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { handleApiRequest } from "../src/api.mjs";
import apiFunction from "../api/[...route].mjs";
import {
  buildItemCatalog,
  buildItemImageUrl,
  formatItemDescription,
  getExclusiveGroup,
  refreshChampionFull,
  refreshItems,
} from "../src/items.mjs";

const championRoles = JSON.parse(await readFile(new URL("../src/champion-roles.json", import.meta.url), "utf8")).champions;

test("item catalog filters map 11 purchasable items and derives tactical tags", () => {
  const catalog = buildItemCatalog({
    "1036": {
      name: "Long Sword",
      description: "",
      plaintext: "",
      maps: { "11": true },
      gold: { total: 350, base: 350, purchasable: true },
      tags: ["Damage"],
      stats: { FlatPhysicalDamageMod: 10 },
      into: ["3033"],
    },
    "3033": {
      name: "Mortal Reminder",
      description: "Applies Grievous Wounds.",
      plaintext: "Anti-heal",
      maps: { "11": true },
      gold: { total: 3000, base: 700, purchasable: true },
      tags: ["ArmorPenetration", "PhysicalDamage", "GrievousWounds"],
      stats: { FlatPhysicalDamageMod: 35, PercentArmorPenetration: 0.3 },
      from: ["1036"],
    },
    "3006": {
      name: "Berserker's Greaves",
      description: "",
      maps: { "11": true },
      gold: { total: 1100, base: 300, purchasable: true },
      tags: ["Boots", "AttackSpeed"],
      stats: { FlatMovementSpeedMod: 45 },
    },
    "2003": {
      name: "Health Potion",
      description: "",
      maps: { "11": true },
      gold: { total: 50, base: 50, purchasable: true },
      tags: ["Consumable", "Jungle", "Lane"],
      stats: {},
    },
    "3865": {
      name: "World Atlas",
      description: "",
      maps: { "11": true },
      gold: { total: 400, base: 400, purchasable: true },
      tags: ["GoldPer", "Lane"],
      stats: {},
    },
    "1101": {
      name: "Scorchclaw Pup",
      description: "Jungle companion.",
      maps: { "11": true },
      gold: { total: 450, base: 450, purchasable: true },
      tags: ["Jungle"],
      stats: {},
    },
    "9991": {
      name: "Other map item",
      maps: { "11": false },
      gold: { total: 1000, purchasable: true },
      tags: [],
      stats: {},
    },
    "9992": {
      name: "Free item",
      maps: { "11": true },
      gold: { total: 0, purchasable: true },
      tags: [],
      stats: {},
    },
  }, "16.23.1");

  assert.deepEqual(Object.keys(catalog.items), ["1036", "1101", "2003", "3006", "3033", "3865"]);
  assert.equal(catalog.items["3033"].category, "LEGENDARY");
  assert.equal(catalog.items["3033"].tacticalTags.is_anti_heal, true);
  assert.equal(catalog.items["3033"].tacticalTags.is_armor_pen, true);
  assert.equal(catalog.items["3006"].category, "BOOTS");
  assert.equal(catalog.items["2003"].category, "CONSUMABLE");
  assert.equal(catalog.items["3865"].tacticalTags.is_support_item, true);
  assert.equal(catalog.items["1101"].tacticalTags.is_jungle_item, true);
  assert.equal(catalog.items["2003"].tacticalTags.is_jungle_item, false);
  assert.deepEqual(getExclusiveGroup("3033"), ["3036", "3033", "3035", "3094", "6676"]);
  assert.equal(getExclusiveGroup("1036"), null);
});

test("formatItemDescription keeps attention, stats, and line breaks and strips every other tag", () => {
  assert.equal(
    formatItemDescription("<mainText><stats><attention>15</attention> Armor</stats><br><br></mainText>"),
    '<span class="item-stats"><span class="item-attention">15</span> Armor</span>',
  );
  assert.equal(
    formatItemDescription("<mainText><stats><attention>35</attention> Attack Damage<br><attention>30%</attention> Armor Penetration</stats><br><br><passive>Grievous Wounds</passive><br>Applies <keyword>40% Wounds</keyword>.</mainText>"),
    '<span class="item-stats"><span class="item-attention">35</span> Attack Damage<br><span class="item-attention">30%</span> Armor Penetration</span><br><br>Grievous Wounds<br>Applies 40% Wounds.',
  );
  assert.equal(formatItemDescription("<active>Active</active> - <font color='#00FF00'>Ward</font><BR/>Line<br />two"), "Active - Ward<br>Line<br>two");
  assert.equal(formatItemDescription("<mainText><stats></stats><br><br></mainText>"), "");
  assert.equal(formatItemDescription(null), "");
  assert.equal(formatItemDescription(undefined), "");
});

test("formatItemDescription output is safe to insert as HTML", () => {
  assert.equal(formatItemDescription('<img src=x onerror="alert(1)">Safe'), "Safe");
  assert.equal(formatItemDescription("<script>alert(1)</script>Safe<style>p{}</style>"), "Safe");
  assert.equal(formatItemDescription('<attention class="x" onclick="alert(1)">9</attention>'), '<span class="item-attention">9</span>');
  assert.equal(formatItemDescription("<a href='javascript:alert(1)'>link</a><!-- note -->"), "link");
  assert.equal(formatItemDescription("1 < 2 & 3 > 2 &amp; &#39;ok&#39;"), "1 &lt; 2 &amp; 3 &gt; 2 &amp; &#39;ok&#39;");
  assert.equal(formatItemDescription("<img src=x onerror=alert(1)"), "&lt;img src=x onerror=alert(1)");
  assert.equal(formatItemDescription("<stats><attention>5</stats> open</attention>"), '<span class="item-stats"><span class="item-attention">5</span></span> open');
  assert.equal(formatItemDescription("<attention>unclosed"), '<span class="item-attention">unclosed</span>');
  const realistic = formatItemDescription("<mainText><stats><attention>15</attention> Armor</stats><iframe src='//evil.test'></iframe></mainText>");
  assert.deepEqual(realistic.match(/<[^>]*>/g), ['<span class="item-stats">', '<span class="item-attention">', "</span>", "</span>"]);
});

test("buildItemImageUrl follows the Data Dragon item image pattern", () => {
  assert.equal(buildItemImageUrl(1029), "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/1029.png");
  assert.equal(buildItemImageUrl("3033", "15.1.1"), "https://ddragon.leagueoflegends.com/cdn/15.1.1/img/item/3033.png");
  const catalog = buildItemCatalog({
    "1029": {
      name: "Cloth Armor",
      description: "<mainText><stats><attention>15</attention> Armor</stats><br><br></mainText>",
      maps: { "11": true },
      gold: { total: 300, base: 300, purchasable: true },
      tags: ["Armor"],
      stats: { FlatArmorMod: 15 },
    },
  }, "16.23.1");
  assert.equal(catalog.items["1029"].iconUrl, buildItemImageUrl("1029", "16.23.1"));
  assert.equal(catalog.items["1029"].descriptionHtml, '<span class="item-stats"><span class="item-attention">15</span> Armor</span>');
  assert.equal(catalog.items["1029"].descriptionHtml.replace(/<[^>]*>/g, ""), "15 Armor");
});

test("replay item popup renders sanitized descriptions and an initials fallback for broken icons", async () => {
  const [client, timeline, styles] = await Promise.all([
    readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
    readFile(new URL("../public/history-timeline.mjs", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
  ]);
  assert.match(client, /description\.innerHTML = item\.descriptionHtml;/);
  assert.doesNotMatch(client, /item\?\.description,/);
  assert.match(client, /image\.onerror = \(\) => \{[^}]*image\.hidden = true;[^}]*image\.after\(initials\(\)\);/);
  assert.match(client, /placeholder\.textContent = itemInitials\(item\?\.name\);/);
  assert.match(timeline, /export function itemInitials\(name\)/);
  assert.match(timeline, /image\.addEventListener\("error", \(\) => \{\s*image\.replaceWith\(makeElement\(document, "span", "event-card-item-placeholder", itemInitials\(name\)\)\);/);
  assert.match(styles, /\.item-attention \{/);
  assert.match(styles, /\.item-stats \{/);
});

test("item metadata is explicit for each curated champion and heuristic-only builds are marked", async () => {
  const damageTypes = new Set(["AD", "AP", "HYBRID", "TRUE"]);
  const attackStyles = new Set(["AUTO_ATTACK", "SPELL_WEAVER", "BURST", "SUSTAINED_DPS", "FRONTLINE", "ENCHANTER"]);
  const threatTags = new Set(["HEAVY_HEAL", "HEAVY_SHIELD", "HEAVY_CC", "ARMOR_STACK", "MR_STACK", "HIGH_BURST", "MOBILE", "POKE", "DIVE", "TANK"]);
  assert.equal(Object.keys(championRoles).length, 71);
  for (const [name, entry] of Object.entries(championRoles)) {
    assert.ok(damageTypes.has(entry.damageType), `${name} damageType`);
    assert.ok(attackStyles.has(entry.attackStyle), `${name} attackStyle`);
    assert.ok(Array.isArray(entry.threatTags) && entry.threatTags.every((tag) => threatTags.has(tag)), `${name} threatTags`);
    assert.ok(Array.isArray(entry.recommendedCoreItems), `${name} recommendedCoreItems`);
    if (!entry.recommendedCoreItems.length) assert.equal(entry.heuristicOnly, true, `${name} heuristicOnly`);
  }
  const fixture = JSON.parse(await readFile(new URL("../src/fixture-multi.json", import.meta.url), "utf8"));
  for (const action of fixture.scenario.games.flatMap((game) => game.actions).filter((entry) => entry.type === "pick")) {
    assert.ok(Object.keys(championRoles).some((name) => name.toLowerCase().replace(/[^a-z0-9]/g, "") === action.character.toLowerCase().replace(/[^a-z0-9]/g, "")), `${action.character} must have curated role metadata`);
  }
});

test("item recommendation panel and drawer expose accessible UI hooks", async () => {
  const html = await readFile(new URL("../public/history.html", import.meta.url), "utf8");
  const client = await readFile(new URL("../public/history.js", import.meta.url), "utf8");
  assert.match(html, /id="team-items-title"/);
  assert.match(html, /id="coach-items"/);
  assert.match(html, /id="opponent-items"/);
  assert.match(html, /id="item-drawer"/);
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="item-detail-title"/);
  assert.match(client, /\/api\/team-items\?sessionId=/);
  assert.match(client, /function handleItemDrawerKeydown/);
  assert.match(client, /sanitizeItemDescription/);
});

test("GET /api/items returns a filtered catalog and reports Data Dragon limitations", async () => {
  const originalFetch = globalThis.fetch;
  const entries = Object.fromEntries(Array.from({ length: 120 }, (_, index) => [String(5000 + index), {
    name: `Test item ${index}`,
    description: "",
    maps: { "11": true },
    gold: { total: 1000, base: 500, purchasable: true },
    tags: [],
    stats: {},
  }]));
  const requestCounts = new Map();
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestCounts.set(url, (requestCounts.get(url) ?? 0) + 1);
    if (url.endsWith("/api/versions.json")) return new Response(JSON.stringify(["16.23.1"]));
    if (url.endsWith("/data/en_US/item.json")) return new Response(JSON.stringify({ data: entries }));
    if (url.endsWith("/data/en_US/championFull.json")) return new Response(JSON.stringify({ data: {} }));
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  try {
    await refreshItems();
    const result = await handleApiRequest("GET", "/api/items", {}, {});
    assert.equal(result.status, 200);
    assert.equal(result.payload.itemCatalogAvailable, true);
    assert.ok(Object.keys(result.payload.items).length >= 100);
    assert.equal(result.payload.dataLimitations.historicalItemWinRates, "not available from this fixture");
    const vercelResponse = await apiFunction.fetch(new Request("https://example.test/api/items"));
    assert.equal(vercelResponse.status, 200);
    assert.equal(vercelResponse.headers.get("Cache-Control"), "no-store");
    assert.equal(Object.keys((await vercelResponse.json()).items).length, Object.keys(result.payload.items).length);
    assert.equal(requestCounts.get("https://ddragon.leagueoflegends.com/api/versions.json"), 1);
    assert.equal(requestCounts.get("https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/item.json"), 1);
    assert.equal(requestCounts.get("https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/championFull.json"), 1);
    await refreshChampionFull();
    assert.equal(requestCounts.get("https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/championFull.json"), 2);
    assert.equal(requestCounts.get("https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/item.json"), 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an unavailable Data Dragon item feed gives the explicit empty-catalog flag", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/versions.json")) return new Response(JSON.stringify(["16.23.1"]));
    if (url.endsWith("/data/en_US/item.json")) return new Response("unavailable", { status: 503 });
    if (url.endsWith("/data/en_US/championFull.json")) return new Response(JSON.stringify({ data: {} }));
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  try {
    await refreshItems();
    const result = await handleApiRequest("GET", "/api/items", {}, {});
    assert.equal(result.payload.itemCatalogAvailable, false);
    assert.deepEqual(result.payload.items, {});
  } finally {
    globalThis.fetch = originalFetch;
  }
});