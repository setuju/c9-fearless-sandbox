import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { analyzeGame } from "../src/historyAnalysis.mjs";
import { buildEventProvenanceId, renderEventCard, resolveEventProvenanceId } from "../public/history-timeline.mjs";

const replaySource = await readFile(new URL("../public/replay.js", import.meta.url), "utf8");
const storySource = await readFile(new URL("../public/story.html", import.meta.url), "utf8");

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

  getAttribute(name) {
    return this.attributes[name] ?? null;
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

function render(event) {
  return renderEventCard(event, { document: testDocument, itemCatalog: new Map() });
}

test("timeline event cards expose a stable provenance ID in the article and header", () => {
  const event = {
    eventIndex: 41,
    sequenceNumber: 108,
    timeSec: 301.2,
    type: "player-killed-player",
    kind: "combat",
    label: "Player killed opponent",
  };
  const first = render(event);
  const second = render({ ...event });
  const provenanceId = first.getAttribute("data-provenance-id");
  const badge = findByClass(first, "event-card-provenance");

  assert.match(provenanceId ?? "", /^EV-[0-9]+-player-killed-player-i41$/);
  assert.equal(second.getAttribute("data-provenance-id"), provenanceId);
  assert.equal(badge?.textContent, provenanceId);
  assert.match(badge?.title ?? "", /provenance/i);
  assert.match(buildEventProvenanceId({ ...event, timeSec: null }), /^EV-unknown-player-killed-player-i41$/);
});

test("event provenance resolves by source coordinates and never by timestamp alone", () => {
  const events = [
    { eventIndex: 41, sequenceNumber: 108, timeSec: 301.2, type: "player-killed-player" },
    { eventIndex: 42, sequenceNumber: 109, timeSec: 301.2, type: "player-killed-player" },
  ];
  assert.equal(resolveEventProvenanceId({
    kind: "event",
    eventIndex: 42,
    sequenceNumber: 109,
    eventType: "player-killed-player",
    timeSec: 301.2,
  }, events), buildEventProvenanceId(events[1]));
  assert.equal(resolveEventProvenanceId({ kind: "event", timeSec: 301.2 }, events), null);
  assert.equal(resolveEventProvenanceId({ kind: "event", eventIndex: 99, timeSec: 301.2 }, events), null);
});

test("mistake analysis distinguishes event references from inventory snapshots", () => {
  const result = analyzeGame({
    teams: [{ id: "blue-team" }, { id: "red-team" }],
    kills: [{
      timeSec: 300,
      eventIndex: 41,
      sequenceNumber: 108,
      type: "player-killed-player",
      killerId: "blue-jungle",
      killerTeamId: "blue-team",
      victimId: "red-mid",
      victimTeamId: "red-team",
      distanceUnits: 621,
    }],
    positionTracks: [],
    finalInventory: [{ playerId: "red-mid", teamId: "red-team", itemIds: ["item-a", "item-b"] }],
  }, {});

  assert.deepEqual(result.mistakes[0].provenance, {
    kind: "event",
    eventIndex: 41,
    sequenceNumber: 108,
    eventType: "player-killed-player",
    timeSec: 300,
  });
  assert.equal(result.mistakes[1].provenance.kind, "snapshot");
  assert.equal(result.mistakes[1].provenance.snapshot, "final-inventory-proxy");
  assert.equal(result.mistakes[1].provenance.timeSec, null);
});

test("replay mistake displays and the story explain the Forensic Trace", () => {
  assert.match(replaySource, /Provenance: \$\{provenanceLabel\(mistake\)\}/);
  assert.match(storySource, /Forensic Trace[\s\S]*?provenance ID[\s\S]*?snapshot/i);
});