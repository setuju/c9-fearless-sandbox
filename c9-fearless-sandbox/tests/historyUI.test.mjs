import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { renderEventCard } from "../public/history-timeline.mjs";

class TestElement {
  constructor(tagName) {
    this.tagName = tagName.toLocaleUpperCase("en-US");
    this.className = "";
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = new Map();
    this._text = "";
  }

  set textContent(value) {
    this._text = String(value ?? "");
    this.children = [];
  }

  get textContent() {
    return this._text + this.children.map((child) => child.textContent).join("");
  }

  append(...children) {
    for (const child of children) {
      this.children.push(child);
      child.parentNode = this;
    }
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "class") this.className = String(value);
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }
}

const testDocument = {
  createElement: (tagName) => new TestElement(tagName),
  createElementNS: (_namespace, tagName) => new TestElement(tagName),
};

function findByClass(root, className) {
  if (root.className?.split(/\s+/).includes(className)) return root;
  for (const child of root.children ?? []) {
    const result = findByClass(child, className);
    if (result) return result;
  }
  return null;
}

function findAllByClass(root, className, results = []) {
  if (root.className?.split(/\s+/).includes(className)) results.push(root);
  for (const child of root.children ?? []) findAllByClass(child, className, results);
  return results;
}

function card(event = {}, options = {}) {
  return renderEventCard({ sequenceNumber: 1, label: "Observed event", ...event }, {
    document: testDocument,
    itemCatalog: new Map(),
    ...options,
  });
}

test("renderEventCard returns an article event card", () => {
  const result = card({ kind: "combat" });
  assert.equal(result.tagName, "ARTICLE");
  assert.ok(result.className.split(" ").includes("event-card"));
});

test("champion card uses Data Dragon splash artwork", () => {
  const result = card({ championKey: "Varus" });
  assert.match(result.style.backgroundImage, /Varus_0\.jpg/);
});

test("inventory items render as named Data Dragon icon buttons", () => {
  const result = card({ stats: { inventory: [
    { id: "uuid-1", name: "Black Cleaver", quantity: 1 },
    { id: "uuid-2", name: "Health Potion", quantity: 2 },
    { id: "uuid-3", name: "Control Ward", quantity: 1 },
  ] } }, {
    itemCatalog: new Map([
      ["3071", { id: "3071", name: "Black Cleaver", iconUrl: "https://cdn.test/3071.png" }],
      ["2003", { id: "2003", name: "Health Potion", iconUrl: "https://cdn.test/2003.png" }],
      ["2055", { id: "2055", name: "Control Ward", iconUrl: "https://cdn.test/2055.png" }],
    ]),
  });
  const grid = findByClass(result, "event-card-items-grid");
  assert.equal(grid.children.length, 3);
  assert.ok(grid.children.every((button) => button.className === "event-card-item"));
  assert.equal(grid.children[0].dataset.itemId, "3071");
  assert.doesNotMatch(result.textContent, /uuid-/);
});

test("inventory icon button opens the existing item detail callback", () => {
  let openedId = null;
  const result = card({ stats: { inventory: [{ id: "uuid", name: "Black Cleaver" }] } }, {
    itemCatalog: new Map([["3071", { id: "3071", name: "Black Cleaver", iconUrl: "/3071.png" }]]),
    openItemDetails: (id) => { openedId = id; },
  });
  findByClass(result, "event-card-item").listeners.get("click")();
  assert.equal(openedId, "3071");
});

test("event position renders a minimap marker using the coordinate scale", () => {
  const result = card({ position: { x: 13058, y: 13708 } });
  const marker = findByClass(result, "event-card-minimap-marker");
  assert.equal(marker.style.left, `${(13058 / 14848) * 100}%`);
  assert.equal(marker.style.top, `${(1 - 13708 / 14848) * 100}%`);
});

test("missing champion and null inventory omit art and item blocks", () => {
  const result = card({ championKey: null, character: null, stats: { inventory: null } });
  assert.equal(result.style.backgroundImage, "none");
  assert.equal(result.style.backgroundColor, "var(--panel)");
  assert.equal(findByClass(result, "event-card-champion-button"), null);
  assert.equal(findByClass(result, "event-card-items"), null);
});

test("champion icon can render when its splash key is unavailable", () => {
  const result = card({ championKey: null, character: "Kai'Sa" }, {
    renderChampionIcon: (name, className) => {
      const icon = new TestElement("img");
      icon.className = className;
      icon.alt = name;
      return icon;
    },
  });
  assert.equal(result.style.backgroundImage, "none");
  assert.equal(findByClass(result, "event-card-champion-icon").alt, "Kai'Sa");
});

test("empty inventory has an explicit empty state and no icon grid", () => {
  const result = card({ stats: { inventory: [] } });
  assert.equal(findByClass(result, "event-card-items-empty").textContent, "No items recorded");
  assert.equal(findByClass(result, "event-card-items-grid"), null);
});

test("position markers clamp coordinates and preserve the inverted origin", () => {
  const origin = card({ position: { x: 0, y: 0 } });
  const originMarker = findByClass(origin, "event-card-minimap-marker");
  assert.equal(originMarker.style.left, "0%");
  assert.equal(originMarker.style.top, "100%");

  const outside = card({ position: { x: 20000, y: 20000 } });
  const outsideMarker = findByClass(outside, "event-card-minimap-marker");
  assert.equal(outsideMarker.style.left, "100%");
  assert.equal(outsideMarker.style.top, "0%");
  assert.equal(findAllByClass(outside, "event-card-minimap-objective").length, 2);
});

test("missing coordinate values do not fabricate a minimap origin", () => {
  const result = card({ position: { x: null, y: null } });
  assert.equal(findByClass(result, "event-card-minimap"), null);
});

test("missing item catalog uses initials and never exposes GRID item identifiers", () => {
  const result = card({ stats: { inventory: [{ id: "private-uuid", name: "Black Cleaver" }] } });
  assert.equal(findByClass(result, "event-card-item-placeholder").textContent, "BC");
  assert.doesNotMatch(result.textContent, /private-uuid|inventory:|respawnClock|loadoutValue:|netWorth:/);
});

test("missing stats are omitted and timestamp falls back to elapsed time", () => {
  const result = card({
    occurredAt: "invalid timestamp",
    timeSec: 83,
    stats: { money: null, netWorth: null, currentHealth: null },
  });
  assert.equal(findByClass(result, "event-card-time").textContent, "1:23");
  assert.equal(findByClass(result, "event-card-stats"), null);
});

test("event cue falls back to a safe readable label", () => {
  const result = card({ coachCue: "" });
  assert.equal(findByClass(result, "event-card-cue").textContent, "Event observed");
});

test("large inventories render every entry and no raw telemetry field labels", () => {
  const result = card({ stats: {
    money: 614,
    netWorth: 11122,
    currentHealth: 2099,
    respawnClock: { seconds: 0 },
    inventory: Array.from({ length: 18 }, (_, index) => ({ id: `uuid-${index}`, name: `Item ${index + 1}` })),
  } });
  assert.equal(findAllByClass(result, "event-card-item").length, 18);
  assert.match(result.textContent, /Gold:614/);
  assert.match(result.textContent, /Net Worth:11,122/);
  assert.match(result.textContent, /HP:2,099/);
  assert.doesNotMatch(result.textContent, /inventory:|respawnClock|money:|loadoutValue:|netWorth:/);
});

test("history timeline is a card container with no raw JSON renderer or tiny type", async () => {
  const [html, script, styles, server] = await Promise.all([
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.js", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(html, /<div id="grid-event-timeline" class="grid-event-timeline"><\/div>/);
  const replayRenderer = script.match(/function renderGridReplay\(payload\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(replayRenderer);
  assert.doesNotMatch(replayRenderer, /JSON\.stringify/);
  assert.match(replayRenderer, /replaceChildren\(\.\.\.timeline\.map\(renderEventCard\)\)/);
  assert.match(styles, /--accent:\s*#00AEEF/i);
  assert.doesNotMatch(styles, /#c4f45b/i);
  assert.match(styles, /\.event-card\s*\{/);
  assert.doesNotMatch(styles, /\.grid-timeline-event[^}]*font-size:\s*[89]px/i);
  const cardRules = styles.split("\n").filter((line) => /^\s*\.event-card(?:-|\s|:)/.test(line));
  for (const line of cardRules) {
    for (const match of line.matchAll(/font-size:\s*(\d+)px|font:\s*[^;]*?\s(\d+)px/g)) {
      const size = Number(match[1] ?? match[2]);
      assert.ok(size >= 13, `event-card data font must be >=13px: ${line}`);
    }
  }
  assert.match(server, /\["\/history-timeline\.mjs", \["history-timeline\.mjs"/);
});