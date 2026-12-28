import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { COUNTER_ITEM_MAP, recommendItemsForChampion } from "../src/itemRecommender.mjs";
import { buildItemCatalog, recommendedBlockItemIds } from "../src/items.mjs";

const championRoles = JSON.parse(await readFile(new URL("../src/champion-roles.json", import.meta.url), "utf8")).champions;

function item(id, overrides = {}) {
  return {
    id,
    name: `Item ${id}`,
    iconUrl: `https://example.test/${id}.png`,
    category: "LEGENDARY",
    tags: [],
    stats: {},
    tacticalTags: {},
    from: [],
    into: [],
    gold: { total: 3000, purchasable: true },
    ...overrides,
  };
}

function makeCatalog() {
  return {
    "3033": item("3033", { tacticalTags: { is_anti_heal: true, is_last_whisper: true } }),
    "3036": item("3036", { tacticalTags: { is_armor_pen: true, is_last_whisper: true } }),
    "6655": item("6655", { tags: ["SpellDamage", "Mana"], stats: { FlatMagicDamageMod: 80 } }),
    "3135": item("3135", { tags: ["SpellDamage", "MagicPenetration"] }),
    "3190": item("3190", { name: "Locket", tags: ["Support", "Aura"], tacticalTags: { is_support_item: true } }),
    "3107": item("3107", { name: "Redemption", tags: ["Support", "Aura"], tacticalTags: { is_support_item: true } }),
    "3001": item("3001", { name: "Abyssal Mask" }),
    "3109": item("3109", { name: "Knight's Vow", tags: ["Support"], tacticalTags: { is_support_item: true } }),
    "3071": item("3071", { name: "Black Cleaver", tags: ["AttackSpeed", "Damage"] }),
    "3222": item("3222", { name: "Mikael's Blessing", tags: ["Support"], tacticalTags: { is_support_item: true } }),
  };
}

const itemCatalog = makeCatalog();

test("heavy-heal lane threats produce a catalogued anti-heal counter", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: championRoles,
    itemCatalog,
  });
  assert.ok(
    recommendations.counterItems.some((candidate) => itemCatalog[candidate.id].tacticalTags.is_anti_heal),
    JSON.stringify(recommendations.counterItems),
  );
});

test("anti-heal items are not shown for a non-heal threat tag", () => {
  const roles = {
    ...championRoles,
    "Dr. Mundo": { ...championRoles["Dr. Mundo"], threatTags: ["ARMOR_STACK"] },
  };
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Dr. Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog,
  });
  assert.equal(recommendations.counterItems.some((candidate) => itemCatalog[candidate.id].tacticalTags.is_anti_heal), false);
});

test("engage-heavy support composition may recommend a support synergy item", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "SUPPORT",
    laneOpponentName: null,
    allyChampions: ["Leona", "Nautilus"],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: championRoles,
    itemCatalog,
  });
  assert.ok(recommendations.teamSynergyItems.some((candidate) => ["3190", "3107"].includes(candidate.id)));
});

test("counter items are not duplicated with core items", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: { ...championRoles, Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: ["3033"] } },
    itemCatalog,
  });
  assert.equal(recommendations.coreItems.some((core) => recommendations.counterItems.some((counter) => core.id === counter.id)), false);
});

test("exclusive Last Whisper alternatives are removed and reported", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: { ...championRoles, Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: ["3036"] } },
    itemCatalog,
  });
  assert.ok(recommendations.excludedByGroup.includes("3033"));
  assert.equal(recommendations.counterItems.some((candidate) => candidate.id === "3033"), false);
});

test("heuristic-only champions receive role-fit core items", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "MID",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: championRoles,
    itemCatalog,
  });
  assert.equal(championRoles.Ahri.heuristicOnly, true);
  assert.ok(recommendations.coreItems.length > 0);
  assert.ok(recommendations.coreItems.every((candidate) => candidate.reason === "Archetype heuristic"));
});

test("Riot recommended item IDs are preferred and labeled distinctly", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "MID",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: championRoles,
    itemCatalog,
    riotRecommendedItems: ["6655"],
  });
  assert.equal(recommendations.coreItems[0].id, "6655");
  assert.equal(recommendations.coreItems[0].reason, "Riot recommended");
});

test("support items are excluded outside support role and owned components boost a core item", () => {
  const data = { ...championRoles, Ahri: { ...championRoles.Ahri, recommendedCoreItems: ["6655"] } };
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "MID",
    laneOpponentName: null,
    allyChampions: ["Leona", "Nautilus"],
    enemyChampions: [],
    currentInventory: ["1026"],
    championCatalog: data,
    itemCatalog: { ...itemCatalog, "1026": item("1026", { category: "COMPONENT", gold: { total: 850, purchasable: true } }), "6655": item("6655", { from: ["1026"] }) },
  });
  assert.equal(recommendations.teamSynergyItems.some((candidate) => candidate.id === "3190"), false);
  assert.equal(recommendations.coreItems[0].reasonDetails.includes("owns component"), true);
});

test("jungle items are excluded outside jungle role", () => {
  const roles = { ...championRoles, Ahri: { ...championRoles.Ahri, recommendedCoreItems: ["6000"] } };
  const catalog = {
    ...itemCatalog,
    "6000": item("6000", { name: "Jungle item", tacticalTags: { is_jungle_item: true } }),
  };
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "MID",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog: catalog,
  });
  assert.equal(recommendations.coreItems.some((candidate) => candidate.id === "6000"), false);
});

test("hybrid champions draw counter items from both AD and AP mappings", () => {
  const roles = { ...championRoles, Jax: { ...championRoles.Jax, damageType: "HYBRID", recommendedCoreItems: [] } };
  const catalog = {
    ...itemCatalog,
    "3165": item("3165", { name: "Morello", tacticalTags: { is_anti_heal: true } }),
  };
  const recommendations = recommendItemsForChampion({
    championName: "Jax",
    role: "TOP",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: ["Mundo"],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog: catalog,
  });
  assert.ok(recommendations.counterItems.some((candidate) => candidate.id === "3165"), JSON.stringify(recommendations.counterItems));
});

test("heal-counter mapping requires the anti-heal tag on the item", () => {
  const roles = {
    ...championRoles,
    Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: [] },
    "Dr. Mundo": { ...championRoles["Dr. Mundo"], threatTags: ["HEAVY_HEAL"] },
  };
  const catalog = {
    ...itemCatalog,
    "3033": item("3033", { tacticalTags: { is_anti_heal: false } }),
  };
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Dr. Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog: catalog,
  });
  assert.equal(recommendations.counterItems.some((candidate) => candidate.id === "3033"), false);
});

test("heal-counter AD mapping does not include Black Cleaver", () => {
  const roles = {
    ...championRoles,
    Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: [] },
    "Dr. Mundo": { ...championRoles["Dr. Mundo"], threatTags: ["HEAVY_HEAL"] },
  };
  const catalog = {
    ...itemCatalog,
    "3071": item("3071", { name: "Black Cleaver", tacticalTags: { is_anti_heal: true } }),
  };
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Dr. Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog: catalog,
  });
  assert.equal(recommendations.counterItems.some((candidate) => candidate.id === "3071"), false);
});

test("shield-counter mapping suggests only anti-shield items", () => {
  const roles = {
    ...championRoles,
    Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: [] },
    "Dr. Mundo": { ...championRoles["Dr. Mundo"], threatTags: ["HEAVY_SHIELD"] },
  };
  const catalog = {
    ...itemCatalog,
    "6695": item("6695", { name: "Serpent's Fang", tacticalTags: { is_anti_shield: true } }),
    "3074": item("3074", { name: "Ravenous Hydra", tacticalTags: { is_anti_shield: false } }),
  };
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: "Dr. Mundo",
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog: catalog,
  });
  assert.ok(recommendations.counterItems.some((candidate) => candidate.id === "6695"));
  assert.equal(recommendations.counterItems.some((candidate) => candidate.id === "3074"), false);
});

test("enemy champions beyond the lane opponent contribute threat counters", () => {
  const roles = { ...championRoles, Aatrox: { ...championRoles.Aatrox, recommendedCoreItems: [] } };
  const recommendations = recommendItemsForChampion({
    championName: "Aatrox",
    role: "TOP",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: ["Mundo"],
    currentInventory: [],
    championCatalog: roles,
    itemCatalog,
  });
  assert.ok(recommendations.counterItems.some((candidate) => itemCatalog[candidate.id].tacticalTags.is_anti_heal));
});

test("counter map keeps armor-pen and magic-pen items on the matching stack type", () => {
  assert.deepEqual([...COUNTER_ITEM_MAP.ARMOR_STACK.AD], ["3036", "3033"]);
  assert.deepEqual([...COUNTER_ITEM_MAP.ARMOR_STACK.AP], []);
  assert.deepEqual([...COUNTER_ITEM_MAP.MR_STACK.AP], ["3135", "4645"]);
  assert.deepEqual([...COUNTER_ITEM_MAP.MR_STACK.AD], []);
  assert.equal(Object.values(COUNTER_ITEM_MAP).flatMap((byType) => Object.values(byType)).flat().includes("4628"), false);
});

test("core quota is backfilled past candidates removed by role or exclusivity filters", () => {
  const recommendations = recommendItemsForChampion({
    championName: "Ahri",
    role: "MID",
    laneOpponentName: null,
    allyChampions: [],
    enemyChampions: [],
    currentInventory: [],
    championCatalog: { ...championRoles, Ahri: { ...championRoles.Ahri, recommendedCoreItems: ["3222", "3033", "3036", "6655", "3135"] } },
    itemCatalog,
  });
  assert.deepEqual(recommendations.coreItems.map((candidate) => candidate.id), ["3033", "6655", "3135"]);
  assert.ok(recommendations.excludedByGroup.includes("3036"));
});

test("starter, consumable, and description-only items are not classified as jungle items", () => {
  const catalog = buildItemCatalog({
    "1500": { name: "Starter", description: "Jungle starter.", maps: { "11": true }, gold: { total: 400, base: 400, purchasable: true }, tags: [], stats: {} },
    "1501": { name: "Description only", description: "Deals bonus damage to jungle monsters.", maps: { "11": true }, gold: { total: 3000, base: 1000, purchasable: true }, tags: ["Damage"], stats: {} },
    "1502": { name: "Consumable", description: "", maps: { "11": true }, gold: { total: 50, base: 50, purchasable: true }, tags: ["Consumable", "Jungle"], stats: {} },
  }, "16.23.1");
  assert.equal(catalog.items["1500"].tacticalTags.is_jungle_item, false);
  assert.equal(catalog.items["1501"].tacticalTags.is_jungle_item, false);
  assert.equal(catalog.items["1502"].tacticalTags.is_jungle_item, false);
});

test("recommended block skips starter blocks and drops consumable ids", () => {
  const champion = {
    recommended: [{
      blocks: [
        { type: "starting", items: [{ id: 1055, count: 1 }, { id: 2003, count: 1 }] },
        { type: "consumable", items: [{ id: 2003, count: 5 }] },
        { type: "essential", items: [{ id: 3033, count: 1 }, { id: 2003, count: 1 }, { id: 6655, count: 1 }] },
      ],
    }],
  };
  assert.deepEqual(recommendedBlockItemIds(champion), ["3033", "6655"]);
  assert.deepEqual(recommendedBlockItemIds({}), []);
});
