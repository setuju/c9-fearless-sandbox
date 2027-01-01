import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

class SmokeClassList {
  constructor(element) {
    this.element = element;
  }

  names() {
    return String(this.element.className ?? "").split(/\s+/).filter(Boolean);
  }

  contains(name) {
    return this.names().includes(name);
  }

  toggle(name, force) {
    const enabled = force ?? !this.contains(name);
    const names = this.names().filter((candidate) => candidate !== name);
    if (enabled) names.push(name);
    this.element.className = names.join(" ");
    return enabled;
  }

  add(...names) {
    for (const name of names) this.toggle(name, true);
  }

  remove(...names) {
    for (const name of names) this.toggle(name, false);
  }
}

class SmokeElement {
  constructor(tagName) {
    this.tagName = String(tagName).toLocaleUpperCase("en-US");
    this.className = "";
    this.classList = new SmokeClassList(this);
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = new Map();
    this.scrollCalls = [];
    this.textContent = "";
    this.value = "";
    this.hidden = false;
    this.disabled = false;
  }

  append(...children) {
    for (const child of children) {
      this.children.push(child);
      child.parentNode = this;
    }
  }

  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }

  remove() {
    const siblings = this.parentNode?.children ?? [];
    if (siblings.includes(this)) siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }

  insertBefore(child, reference) {
    child.remove?.();
    const index = reference ? this.children.indexOf(reference) : -1;
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    child.parentNode = this;
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, callback) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
  }

  dispatch(type) {
    return Promise.all((this.listeners.get(type) ?? []).map((callback) => callback({ type, target: this })));
  }

  querySelectorAll(selector) {
    return findAllByClass(this, selector.replace(/^\./, "")).filter((element) => element !== this);
  }

  scrollIntoView(options) {
    this.scrollCalls.push(options);
  }

  scrollTo(options) {
    this.scrollCalls.push(options);
  }
}

function findAllByClass(root, className, results = []) {
  if (root.classList?.contains(className)) results.push(root);
  for (const child of root.children ?? []) findAllByClass(child, className, results);
  return results;
}

const FILTERS = [
  { key: "draft", id: "filter-draft", label: "Draft Picks", checked: true },
  { key: "kills", id: "filter-kills", label: "Kills (Heroes)", checked: true },
  { key: "objectives", id: "filter-objectives", label: "Objectives (Drakes, Grubs, Baron)", checked: true },
  { key: "levels", id: "filter-levels", label: "Level Ups", checked: true },
  { key: "purchases", id: "filter-purchases", label: "Item Purchases (buy)", checked: false },
  { key: "sells", id: "filter-sells", label: "Item Sells (sell)", checked: false },
  { key: "lost", id: "filter-lost", label: "Item Lost (lost)", checked: false },
];
const ALL_SHOWN = Object.fromEntries(FILTERS.map(({ key }) => [key, true]));
const ALL_HIDDEN = Object.fromEntries(FILTERS.map(({ key }) => [key, false]));

const timeline = [
  { sequenceNumber: 1, type: "team-picked-character", kind: "draft", label: "Pick: Aatrox" },
  { sequenceNumber: 2, type: "team-banned-character", kind: "draft", label: "Ban: Ahri" },
  { sequenceNumber: 3, type: "player-purchased-item", kind: "item", timeSec: 5, label: "Blue Top purchased item · Doran's Blade" },
  { sequenceNumber: 4, type: "player-purchased-item", kind: "item", timeSec: 20, label: "Red Mid purchased item · Doran's Ring" },
  { sequenceNumber: 5, type: "player-completed-increaseLevel", kind: "level", timeSec: 120, label: "Blue Top gained a level" },
  { sequenceNumber: 6, type: "player-killed-player", kind: "combat", timeSec: 283, label: "Blue Top killed Red Mid" },
  { sequenceNumber: 7, type: "player-lost-item", kind: "item", timeSec: 283, label: "Red Mid lost item · Health Potion" },
  { sequenceNumber: 8, type: "player-sold-item", kind: "item", timeSec: 400, label: "Red Mid sold item · Doran's Ring" },
  { sequenceNumber: 9, type: "player-completed-slayDragon", kind: "objective", timeSec: 600, label: "Blue Jungle · slayDragon" },
  { sequenceNumber: 10, type: "player-completed-destroyTower", kind: "structure", timeSec: 900, label: "Blue Bot · destroyTower" },
  { sequenceNumber: 11, type: "player-acquired-item", kind: "item", timeSec: 950, label: "Blue Bot acquired item · Elixir" },
  { sequenceNumber: 12, type: "player-purchased-item", kind: "item", timeSec: 1100, label: "Blue Top purchased item · Trinity Force" },
  { sequenceNumber: 13, type: "team-won-game", kind: "result", timeSec: 1200, label: "team won game" },
];

function replayPayload(events, mistakes = []) {
  return {
    game: { gameNumber: 1, teams: [{ name: "Blue" }, { name: "Red" }], outcomeVerified: false },
    stream: { envelopesRead: events.length, relevantEvents: events.length },
    analysis: {
      byTeam: [],
      limitations: [],
      mistakeAnalysis: { outcomeVerified: true, mistakes, whatIf: [], gameplayEscort: null, winCauses: [] },
    },
    timeline: events,
  };
}

const mistake = (timeSec) => ({
  type: "early_death",
  timeSec,
  role: "MID",
  confidence: "medium",
  evidence: { killerId: "24908", distanceUnits: 621.18 },
  remediation: "Track the enemy jungler before trading.",
});

const smokeNodes = new Map();
const smokeNode = (selector) => {
  if (!smokeNodes.has(selector)) smokeNodes.set(selector, new SmokeElement("div"));
  return smokeNodes.get(selector);
};
const fetchPayloads = {
  "/api/grid/status": { available: false, note: "Local GRID data is not configured in this smoke test." },
  "/api/champions": { champions: {} },
  "/api/items": { items: {} },
  "/sample-replay.json": replayPayload(timeline, [mistake(283), mistake(1100)]),
};

globalThis.document = {
  querySelector: smokeNode,
  createElement: (tagName) => new SmokeElement(tagName),
};
globalThis.window = {};
globalThis.fetch = async (path) => ({
  ok: Object.hasOwn(fetchPayloads, path),
  json: async () => fetchPayloads[path] ?? { error: `No smoke payload for ${path}` },
});

const replay = await import("../public/replay.js").catch((error) => ({ importError: error }));

function replayExport(name) {
  assert.equal(replay.importError, undefined, `public/replay.js must load in the smoke DOM: ${replay.importError?.stack}`);
  assert.notEqual(replay[name], undefined, `public/replay.js must export ${name}`);
  return replay[name];
}

const sequences = (events) => events.map((event) => event.sequenceNumber);

test("replay page offers a Filter Events dropdown with the seven checkboxes next to the playback controls", async () => {
  const [html, styles] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
  ]);
  const controls = html.indexOf('<div class="timeline-playback"');
  const controlsEnd = html.indexOf('<div class="timeline-scrubber">');
  const dropdown = html.indexOf('<details id="timeline-filter"');
  assert.ok(controls > 0 && controlsEnd > controls);
  assert.ok(dropdown > html.indexOf('id="show-what-went-wrong"') && dropdown < controlsEnd, "the dropdown sits with the playback controls, above the scrubber and timeline");
  assert.equal(html.match(/id="timeline-filter"/g).length, 1);

  const menu = html.slice(dropdown, html.indexOf("</details>", dropdown));
  assert.match(menu, /<summary[^>]*>Filter Events\b/);
  const boxes = [...menu.matchAll(/<label[^>]*><input id="([a-z-]+)" type="checkbox"( checked)?>\s*([^<]+?)\s*<\/label>/g)]
    .map(([, id, checked, label]) => ({ id, label, checked: Boolean(checked) }));
  assert.deepEqual(boxes, FILTERS.map(({ id, label, checked }) => ({ id, label, checked })));

  const defaults = replayExport("DEFAULT_EVENT_FILTERS");
  assert.deepEqual({ ...defaults }, Object.fromEntries(FILTERS.map(({ key, checked }) => [key, checked])), "script defaults agree with the page markup");
  for (const { id, checked } of FILTERS) {
    assert.equal(smokeNode(`#${id}`).checked, checked, `#${id} starts ${checked ? "checked" : "unchecked"}`);
  }

  assert.match(styles, /\.timeline-filter\s*\{[^}]*position:\s*relative/);
  assert.match(styles, /\.timeline-filter-menu\s*\{[^}]*position:\s*relative/);
  assert.match(styles, /\.timeline-filter\[open\]\s*\{[^}]*flex-basis:\s*100%/);
  for (const line of styles.split("\n").filter((candidate) => /^\s*\.timeline-filter/.test(candidate))) {
    for (const match of line.matchAll(/font-size:\s*(\d+)px|font:\s*[^;]*?\s(\d+)px/g)) {
      assert.ok(Number(match[1] ?? match[2]) >= 13, `filter type must be >=13px: ${line}`);
    }
  }
});

test("filterTimelineEvents removes the events of every unchecked category", () => {
  const filterTimelineEvents = replayExport("filterTimelineEvents");
  const snapshot = JSON.stringify(timeline);

  assert.deepEqual(sequences(filterTimelineEvents(timeline)), [1, 2, 5, 6, 9, 10, 11, 13], "item buys, sells and losses are hidden by default");
  assert.deepEqual(filterTimelineEvents(timeline, ALL_SHOWN), timeline);
  assert.notEqual(filterTimelineEvents(timeline, ALL_SHOWN), timeline, "a new array is returned");
  assert.deepEqual(sequences(filterTimelineEvents(timeline, ALL_HIDDEN)), [10, 11, 13], "events outside the seven categories are never removed");

  const hiddenBy = (key) => {
    const shown = new Set(sequences(filterTimelineEvents(timeline, { ...ALL_SHOWN, [key]: false })));
    return sequences(timeline).filter((sequence) => !shown.has(sequence));
  };
  assert.deepEqual(hiddenBy("draft"), [1, 2]);
  assert.deepEqual(hiddenBy("kills"), [6]);
  assert.deepEqual(hiddenBy("objectives"), [9]);
  assert.deepEqual(hiddenBy("levels"), [5]);
  assert.deepEqual(hiddenBy("purchases"), [3, 4, 12]);
  assert.deepEqual(hiddenBy("sells"), [8]);
  assert.deepEqual(hiddenBy("lost"), [7]);

  assert.deepEqual(sequences(filterTimelineEvents(timeline, { purchases: true })), [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13], "unspecified categories keep their defaults");

  const extra = [
    { sequenceNumber: 1, type: "player-multikilled-player" },
    { sequenceNumber: 2, type: "player-completed-slayVoidGrub" },
    { sequenceNumber: 3, type: "player-completed-slayBaron" },
    { sequenceNumber: 4, kind: "combat" },
    { sequenceNumber: 5, kind: "objective" },
    { sequenceNumber: 6, kind: "level" },
    { sequenceNumber: 7, kind: "draft" },
    { sequenceNumber: 8, type: "player-!purchased-item", kind: "item" },
    { sequenceNumber: 9, type: "player-pickedUp-item", kind: "item" },
    { sequenceNumber: 10, type: "player-used-ability", kind: "ability" },
    { sequenceNumber: 11, type: "game-respawned-player", kind: "respawn" },
    { sequenceNumber: 12, kind: "item" },
    { sequenceNumber: 13 },
  ];
  assert.deepEqual(sequences(filterTimelineEvents(extra, { ...ALL_SHOWN, kills: false })), [2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(sequences(filterTimelineEvents(extra, { ...ALL_SHOWN, objectives: false })), [1, 4, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(sequences(filterTimelineEvents(extra, ALL_HIDDEN)), [8, 9, 10, 11, 12, 13], "only exact buy, sell and lost types count as those item categories");

  assert.deepEqual(filterTimelineEvents([], ALL_HIDDEN), []);
  assert.deepEqual(filterTimelineEvents(undefined), []);
  assert.deepEqual(filterTimelineEvents([null, undefined, {}], ALL_HIDDEN), [null, undefined, {}]);
  assert.equal(JSON.stringify(timeline), snapshot, "the source timeline is not mutated");
});

test("filteredIndexForSource keeps the playback position when the filtered array changes", () => {
  const filteredIndexForSource = replayExport("filteredIndexForSource");
  const visible = [0, 1, 4, 5, 8, 9, 10, 12];
  assert.equal(filteredIndexForSource(visible, 8), 4, "an event that stays visible stays selected");
  assert.equal(filteredIndexForSource(visible, 0), 0);
  assert.equal(filteredIndexForSource(visible, 12), 7);
  assert.equal(filteredIndexForSource(visible, 6), 4, "a hidden event hands over to the next visible one");
  assert.equal(filteredIndexForSource(visible, 11), 7);
  assert.equal(filteredIndexForSource([0, 1, 4], 9), 2, "past the end falls back to the last visible event");
  assert.equal(filteredIndexForSource(visible, "not a number"), 0);
  assert.equal(filteredIndexForSource(visible, undefined), 0);
  assert.equal(filteredIndexForSource([], 3), 0);
  assert.equal(filteredIndexForSource(undefined, 3), 0);
});

test("replay page renders the filtered timeline and keeps scrubber and playback in step with it", async () => {
  replayExport("filterTimelineEvents");
  const timelineNode = smokeNode("#grid-event-timeline");
  const scrubber = smokeNode("#timeline-scrubber");
  const currentTime = smokeNode("#current-time");
  const totalTime = smokeNode("#total-time");
  const status = smokeNode("#timeline-playback-status");
  const hiddenCount = smokeNode("#timeline-filter-count");
  const cards = () => timelineNode.children;
  const shown = () => cards().map((card) => Number(card.dataset.timelineIndex) + 1);
  const headers = () => cards().map((card) => findAllByClass(card, "event-card-time")[0].textContent);
  const activeIndex = () => cards().findIndex((card) => card.classList.contains("is-active"));
  const activeSequence = () => shown()[activeIndex()];
  const setFilter = async (id, checked) => {
    smokeNode(`#${id}`).checked = checked;
    await smokeNode(`#${id}`).dispatch("change");
  };
  const seek = async (value) => {
    scrubber.value = String(value);
    await scrubber.dispatch("input");
    await scrubber.dispatch("change");
  };

  assert.equal(hiddenCount.textContent, "", "nothing is reported hidden before a replay is loaded");
  await smokeNode("#load-sample-btn").dispatch("click");

  assert.deepEqual(shown(), [1, 2, 5, 6, 9, 10, 11, 13], "item buys, sells and losses are filtered out before the cards are rendered");
  assert.deepEqual(headers(), ["--:--", "--:--", "02:00", "04:43", "10:00", "15:00", "15:50", "20:00"]);
  assert.equal(hiddenCount.textContent, "5 hidden");
  assert.equal(smokeNode("#grid-timeline-empty").hidden, true);
  assert.equal(activeIndex(), 0);
  assert.equal(scrubber.disabled, false);
  assert.equal(scrubber.value, "0");
  assert.equal(totalTime.textContent, "20:00");
  assert.match(status.textContent, /No timestamp-matched mistakes|Event 1 of 8/);

  await seek(50);
  assert.equal(activeSequence(), 9, "the scrubber seeks within the filtered array");
  assert.equal(currentTime.textContent, "10:00");
  assert.match(status.textContent, /Event 5 of 8 · 1x · 1 timestamp-matched mistake · 5 hidden by filters$/);

  await smokeNode("#timeline-step-forward").dispatch("click");
  assert.equal(activeSequence(), 10, "stepping skips the hidden events");
  assert.equal(scrubber.value, "75");

  await smokeNode("#show-what-went-wrong").dispatch("click");
  assert.equal(smokeNode("#show-what-went-wrong").attributes["aria-pressed"], "true");

  await setFilter("filter-purchases", true);
  assert.deepEqual(shown(), [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13], "checking a box re-renders the timeline with that category");
  assert.deepEqual(headers(), ["--:--", "--:--", "00:05", "00:20", "02:00", "04:43", "10:00", "15:00", "15:50", "18:20", "20:00"]);
  assert.equal(hiddenCount.textContent, "2 hidden");
  assert.equal(activeSequence(), 10, "the selected event stays selected when the array around it changes");
  assert.equal(activeIndex(), 7);
  assert.deepEqual(cards()[7].scrollCalls.at(-1), { behavior: "instant", block: "nearest", inline: "center" });
  assert.equal(scrubber.value, "75");
  assert.equal(currentTime.textContent, "15:00");
  assert.equal(totalTime.textContent, "20:00");
  assert.match(status.textContent, /^Paused · Event 8 of 11 · 1x · 2 timestamp-matched mistakes · mistake highlights on · 2 hidden by filters$/);
  assert.equal(smokeNode("#show-what-went-wrong").attributes["aria-pressed"], "true", "changing a filter keeps the mistake highlight setting");
  assert.equal(timelineNode.classList.contains("show-mistakes"), true);
  assert.equal(cards()[9].classList.contains("is-mistake"), true, "mistakes are re-matched against the cards now shown");

  const realTimers = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  const intervals = new Map();
  let nextInterval = 1;
  globalThis.setInterval = (callback) => { intervals.set(nextInterval, callback); return nextInterval++; };
  globalThis.clearInterval = (id) => intervals.delete(id);
  const tick = () => { for (const callback of [...intervals.values()]) callback(); };
  try {
    await seek(24);
    assert.equal(activeSequence(), 6);
    await smokeNode("#timeline-play").dispatch("click");
    assert.equal(intervals.size, 1);

    await setFilter("filter-kills", false);
    assert.deepEqual(shown(), [1, 2, 3, 4, 5, 9, 10, 11, 12, 13]);
    assert.equal(activeSequence(), 9, "when the selected event is filtered out the next visible event is selected");
    assert.equal(currentTime.textContent, "10:00");
    assert.equal(scrubber.value, "50");
    assert.equal(intervals.size, 1, "playback keeps running across a filter change");
    assert.match(status.textContent, /^Playing · Event 6 of 10 · /);

    tick();
    assert.equal(activeSequence(), 10, "playback advances through the filtered array");
    await setFilter("filter-purchases", false);
    assert.deepEqual(shown(), [1, 2, 5, 9, 10, 11, 13]);
    assert.equal(activeSequence(), 10);
    assert.equal(intervals.size, 1);
    tick();
    assert.equal(activeSequence(), 11);
    assert.equal(currentTime.textContent, "15:50");
    tick();
    assert.equal(activeSequence(), 13);
    assert.equal(scrubber.value, "100");
    assert.equal(intervals.size, 0, "playback stops at the last visible event");

    await setFilter("filter-kills", true);
    assert.deepEqual(shown(), [1, 2, 5, 6, 9, 10, 11, 13]);
    assert.equal(activeSequence(), 13);
    assert.equal(intervals.size, 0, "a filter change does not start playback on its own");
  } finally {
    globalThis.setInterval = realTimers.setInterval;
    globalThis.clearInterval = realTimers.clearInterval;
  }

  await setFilter("filter-levels", false);
  await setFilter("filter-sells", true);
  await smokeNode("#load-sample-btn").dispatch("click");
  assert.deepEqual(shown(), [1, 2, 6, 8, 9, 10, 11, 13], "the chosen filters apply to the next replay that is loaded");
  assert.equal(hiddenCount.textContent, "5 hidden");
  assert.equal(activeIndex(), 0);
  assert.equal(scrubber.value, "0");
  assert.deepEqual(timelineNode.scrollCalls.at(-1), { left: 0, behavior: "instant" });

  await setFilter("filter-levels", true);
  await setFilter("filter-sells", false);
  assert.deepEqual(shown(), [1, 2, 5, 6, 9, 10, 11, 13]);
});

test("replay page explains an empty timeline when every event is filtered out", async () => {
  replayExport("filterTimelineEvents");
  const timelineNode = smokeNode("#grid-event-timeline");
  const empty = smokeNode("#grid-timeline-empty");
  const status = smokeNode("#timeline-playback-status");
  const scrubber = smokeNode("#timeline-scrubber");
  const hiddenCount = smokeNode("#timeline-filter-count");

  fetchPayloads["/sample-replay.json"] = replayPayload(timeline.filter((event) => event.type === "player-purchased-item"));
  await smokeNode("#load-sample-btn").dispatch("click");
  assert.equal(timelineNode.children.length, 0);
  assert.equal(empty.hidden, false);
  assert.match(empty.textContent, /All 3 events in this replay are hidden by the current filters/);
  assert.match(status.textContent, /hidden by the current filters/);
  assert.equal(hiddenCount.textContent, "3 hidden");
  assert.equal(scrubber.disabled, true);
  assert.equal(smokeNode("#timeline-play").disabled, true);
  assert.equal(smokeNode("#total-time").textContent, "00:00");

  smokeNode("#filter-purchases").checked = true;
  await smokeNode("#filter-purchases").dispatch("change");
  assert.equal(timelineNode.children.length, 3);
  assert.equal(empty.hidden, true);
  assert.equal(hiddenCount.textContent, "");
  assert.equal(scrubber.disabled, false);
  assert.equal(smokeNode("#total-time").textContent, "18:20");
  assert.match(status.textContent, /^Paused · Event 1 of 3 · 1x · no timestamp-matched mistakes$/);

  fetchPayloads["/sample-replay.json"] = replayPayload([]);
  await smokeNode("#load-sample-btn").dispatch("click");
  assert.equal(timelineNode.children.length, 0);
  assert.equal(empty.hidden, false);
  assert.equal(empty.textContent, "No relevant timeline events were associated with this game ID.");
  assert.equal(hiddenCount.textContent, "");
  assert.doesNotMatch(status.textContent, /filters/);
});
