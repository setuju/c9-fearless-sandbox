import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { renderEventCard } from "../public/history-timeline.mjs";
import * as itemsModule from "../src/items.mjs";

const replaySource = await readFile(new URL("../public/replay.js", import.meta.url), "utf8");

function loadFormatMistakeEvidence() {
  const declaration = replaySource.match(/^function formatMistakeEvidence\(evidenceJson\) \{\n[\s\S]*?\n\}\n/m);
  assert.ok(declaration, "public/replay.js must declare function formatMistakeEvidence(evidenceJson)");
  return new Function(`${declaration[0]}\nreturn formatMistakeEvidence;`)();
}

class SmokeElement {
  constructor(tagName) {
    this.tagName = String(tagName).toLocaleUpperCase("en-US");
    this.className = "";
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = new Map();
    this.textContent = "";
  }

  append(...children) {
    for (const child of children) {
      this.children.push(child);
      child.parentNode = this;
    }
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  replaceWith(replacement) {
    const index = this.parentNode.children.indexOf(this);
    this.parentNode.children[index] = replacement;
    replacement.parentNode = this.parentNode;
  }
}

function findAllByClass(root, className, results = []) {
  if (String(root.className ?? "").split(/\s+/).includes(className)) results.push(root);
  for (const child of root.children ?? []) findAllByClass(child, className, results);
  return results;
}

const trinketSource = (name, extra = {}) => ({
  name,
  description: "<mainText><active>Active</active> - Trinket</mainText>",
  plaintext: "",
  maps: { "11": true },
  gold: { base: 0, purchasable: true, total: 0, sell: 0 },
  tags: ["Active", "Trinket", "Vision"],
  stats: {},
  ...extra,
});

test("formatMistakeEvidence turns mistake evidence into sentences instead of raw JSON", () => {
  const formatMistakeEvidence = loadFormatMistakeEvidence();
  const early = { killerId: "24908", killerTeamId: "20484", distanceUnits: 621.1803280851703 };
  assert.equal(formatMistakeEvidence(early), "Player was killed by an enemy from 621 units away.");
  assert.equal(formatMistakeEvidence(JSON.stringify(early)), "Player was killed by an enemy from 621 units away.");
  assert.equal(formatMistakeEvidence({ killerId: "24908", distanceUnits: 0 }), "Player was killed by an enemy from 0 units away.");
  assert.equal(formatMistakeEvidence({ killerId: "24908", killerTeamId: "20484" }), "Player was killed by an enemy; the distance was not recorded.");
  assert.equal(formatMistakeEvidence({ killerId: "24908", distanceUnits: null }), "Player was killed by an enemy; the distance was not recorded.");

  assert.equal(formatMistakeEvidence({ objectiveType: "Baron" }), "Enemy secured Baron uncontested.");
  assert.equal(
    formatMistakeEvidence({ objectiveType: "player-completed-slayMountainDrake", securedByTeamId: "52416", radiusUnits: 2000, lookbackSec: 15 }),
    "Enemy secured Mountain Drake uncontested.",
  );
  assert.equal(formatMistakeEvidence('{"objectiveType":"player-completed-slayRiftScuttlerTop"}'), "Enemy secured Rift Scuttler Top uncontested.");

  assert.equal(
    formatMistakeEvidence({ structureType: "player-completed-destroyTurretPlateTop1", destroyedByTeamId: "20484", radiusUnits: 1500, lookbackSec: 10 }),
    "Enemy took Turret Plate Top 1 with no defender within 1500 units.",
  );
  assert.equal(
    formatMistakeEvidence({ observedItemEntries: 2, inventoryObservedAt25: false, note: "Final inventory used as a low-confidence proxy." }),
    "Only 2 distinct items were recorded in the inventory. Final inventory used as a low-confidence proxy.",
  );
  assert.equal(formatMistakeEvidence({ winnerKillsAt15: 8, flagged: true }), "Winner kills at 15: 8; Flagged: yes.");

  const empty = "No additional evidence details were recorded.";
  for (const input of [undefined, null, "", {}, [], "{broken", "[1,2", 42, { nested: { killer: 1 } }]) {
    assert.equal(formatMistakeEvidence(input), empty);
  }

  const samples = [
    early,
    { killerId: "1" },
    { objectiveType: "player-completed-slayMountainDrake" },
    { structureType: "player-completed-destroyTurretPlateMid1" },
    { observedItemEntries: 1, note: "Inventory snapshot nearest minute 25." },
    { unknownKey: "value", count: 3.14159 },
    null,
    "{broken",
  ];
  for (const sample of samples) {
    const text = formatMistakeEvidence(sample);
    assert.doesNotMatch(text, /[{}[\]"]/, `raw JSON leaked for ${JSON.stringify(sample)}: ${text}`);
    assert.doesNotMatch(text, /undefined|null|NaN/, `placeholder leaked for ${JSON.stringify(sample)}: ${text}`);
    assert.match(text, /\.$/);
  }
});

test("replay mistake renderers use formatMistakeEvidence and never stringify evidence", () => {
  assert.doesNotMatch(replaySource, /JSON\.stringify\(mistake\.evidence/);
  const uses = replaySource.match(/evidence\.textContent = `Observed evidence: \$\{formatMistakeEvidence\(mistake\.evidence\)\}`;/g) ?? [];
  assert.equal(uses.length, 2, "both the playback overlay and the mistake list must humanize evidence");
});

test("trinkets from the hardcoded map get a name, a Data Dragon icon, and an initials fallback", () => {
  assert.deepEqual(itemsModule.TRINKET_ITEMS, {
    "3340": { name: "Stealth Ward", image: "3340.png" },
    "3364": { name: "Oracle Lens", image: "3364.png" },
    "3363": { name: "Farsight Alteration", image: "3363.png" },
  });

  const catalog = itemsModule.buildItemCatalog({
    "1029": {
      name: "Cloth Armor",
      description: "",
      maps: { "11": true },
      gold: { total: 300, base: 300, purchasable: true },
      tags: ["Armor"],
      stats: {},
    },
    "3340": trinketSource("Warding Totem"),
    "3363": trinketSource("Farsight Alteration", { gold: { base: 0, purchasable: false, total: 0, sell: 0 } }),
    "3364": trinketSource("Oracle Lens"),
    "9992": trinketSource("Free item", { tags: [] }),
  }, "16.23.1");

  assert.deepEqual(Object.keys(catalog.items), ["1029", "3340", "3363", "3364"]);
  for (const [id, expected] of Object.entries(itemsModule.TRINKET_ITEMS)) {
    assert.equal(catalog.items[id].name, expected.name);
    assert.equal(catalog.items[id].iconUrl, `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/${expected.image}`);
    assert.equal(catalog.items[id].category, "TRINKET");
    assert.equal(catalog.items[id].gold.total, 0);
    assert.equal(catalog.items[id].descriptionHtml, "Active - Trinket");
  }
  assert.deepEqual(Object.keys(itemsModule.buildItemCatalog({}, "16.23.1").items), []);

  const card = renderEventCard({
    sequenceNumber: 1,
    label: "Observed event",
    stats: { inventory: [
      { id: "93d4e779-86fe-3e64-bf65-5c19fe10119c", name: "Stealth Ward", quantity: 1 },
      { id: "cec7cdb2-0634-36fc-9bc3-19bdf26ff436", name: "Oracle Lens", quantity: 1 },
      { id: "5075c1e1-afbd-34f1-92da-738cb1986428", name: "Farsight Alteration", quantity: 1 },
    ] },
  }, {
    document: { createElement: (tagName) => new SmokeElement(tagName) },
    itemCatalog: new Map(Object.entries(catalog.items)),
  });
  const buttons = findAllByClass(card, "event-card-item");
  assert.deepEqual(buttons.map((button) => button.dataset.itemId), ["3340", "3364", "3363"]);
  assert.deepEqual(buttons.map((button) => button.disabled), [false, false, false]);
  assert.deepEqual(buttons.map((button) => button.children[0].src), [
    "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3340.png",
    "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3364.png",
    "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3363.png",
  ]);

  for (const button of buttons) button.children[0].listeners.get("error")();
  assert.deepEqual(buttons.map((button) => button.children[0].tagName), ["SPAN", "SPAN", "SPAN"]);
  assert.deepEqual(buttons.map((button) => button.children[0].className), Array(3).fill("event-card-item-placeholder"));
  assert.deepEqual(buttons.map((button) => button.children[0].textContent), ["SW", "OL", "FA"]);
});
