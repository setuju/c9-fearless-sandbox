import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createReplayPlayback } from "../public/replay-playback.mjs";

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

  getAttribute(name) {
    return this.attributes[name] ?? null;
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

const samplePayload = {
  game: { gameNumber: 1, teams: [{ name: "Blue" }, { name: "Red" }], outcomeVerified: false },
  stream: { envelopesRead: 8, relevantEvents: 8 },
  analysis: {
    byTeam: [],
    limitations: [],
    mistakeAnalysis: {
      outcomeVerified: true,
      mistakes: [{
        type: "early_death",
        timeSec: 283,
        role: "MID",
        confidence: "medium",
        evidence: { killerId: "24908", distanceUnits: 621.18 },
        remediation: "Track the enemy jungler before trading.",
      }],
      whatIf: [],
      gameplayEscort: null,
      winCauses: [],
    },
  },
  timeline: [
    { sequenceNumber: 1, occurredAt: "2025-03-01T00:00:01.000Z", kind: "draft", label: "Pick: Aatrox" },
    { sequenceNumber: 2, occurredAt: "2025-03-01T00:00:02.000Z", kind: "draft", label: "Ban: Ahri" },
    { sequenceNumber: 3, occurredAt: "2025-03-01T00:05:00.000Z", timeSec: 0, kind: "level", label: "Game clock started" },
    { sequenceNumber: 4, occurredAt: "2025-03-01T00:09:43.000Z", timeSec: 283, kind: "combat", label: "First blood" },
    { sequenceNumber: 5, timeSec: 283, kind: "combat", label: "Assist" },
    { sequenceNumber: 6, timeSec: 600, kind: "objective", label: "Drake" },
    { sequenceNumber: 7, timeSec: 1200.9, kind: "structure", label: "Nexus turret" },
    { sequenceNumber: 8, timeSec: "1200", kind: "result", label: "Game ended" },
  ],
};

const smokeNodes = new Map();
const smokeNode = (selector) => {
  if (!smokeNodes.has(selector)) smokeNodes.set(selector, new SmokeElement("div"));
  return smokeNodes.get(selector);
};
const fetchPayloads = {
  "/api/grid/status": { available: false, note: "Local GRID data is not configured in this smoke test." },
  "/api/champions": { champions: {} },
  "/api/items": { items: {} },
  "/sample-replay.json": samplePayload,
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
  assert.equal(typeof replay[name], "function", `public/replay.js must export ${name}()`);
  return replay[name];
}

test("formatTime renders seconds as zero-padded mm:ss", () => {
  const formatTime = replayExport("formatTime");
  assert.equal(formatTime(283), "04:43");
  assert.equal(formatTime("283"), "04:43");
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(9), "00:09");
  assert.equal(formatTime(59.99), "00:59");
  assert.equal(formatTime(60), "01:00");
  assert.equal(formatTime(600), "10:00");
  assert.equal(formatTime(3599), "59:59");
  assert.equal(formatTime(3725), "62:05");
  for (const invalid of [undefined, null, "", "  ", "soon", NaN, Infinity, -1, true, {}, []]) {
    assert.equal(formatTime(invalid), "--:--", `formatTime(${JSON.stringify(invalid)}) should be the unknown-time label`);
  }
});

test("replay page places the scrubber and its time labels above the timeline", async () => {
  const [html, styles] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
  ]);
  const scrubber = html.indexOf('<input type="range" id="timeline-scrubber" min="0" max="100" value="0">');
  const labels = html.indexOf('<span id="current-time">00:00</span> / <span id="total-time">00:00</span>');
  const timeline = html.indexOf('<div id="grid-event-timeline"');
  assert.ok(scrubber > html.indexOf('id="grid-timeline-title"'), "scrubber must sit inside the timeline section");
  assert.ok(scrubber < timeline, "scrubber must be above the timeline");
  assert.ok(labels > scrubber && labels < timeline, "time labels must follow the scrubber, above the timeline");
  assert.match(html, /<label[^>]*for="timeline-scrubber"[^>]*>[^<]+<\/label>/);
  assert.equal(html.match(/id="timeline-scrubber"/g).length, 1);
  assert.match(styles, /\.timeline-scrubber\s*\{[^}]*display:\s*flex/);
  assert.match(styles, /\.timeline-scrubber input\[type="range"\]\s*\{[^}]*accent-color:\s*var\(--accent\)/);
  assert.match(html, /id="grid-replay-result"[^>]*data-replay-mode="coach"/);
  assert.match(html, /id="replay-coach-toggle"[^>]*aria-pressed="true"/);
  assert.match(html, /id="replay-analyst-toggle"[^>]*aria-pressed="false"/);
  assert.match(html, /Rule-based GRID evidence is a coaching signal, not causal proof; verify the wave state and TP before acting\./);
  assert.match(html, /<details id="replay-technical-details"[^>]*replay-analyst-only/);
  assert.match(html, /id="replay-timeline-marker-track"[^>]*data-slider-track/);
  assert.match(styles, /html\[data-replay-mode="coach"\] \.event-card-seq/);
});

test("scrubber positions map to event indexes by game time and back", () => {
  const buildScrubberTimes = replayExport("buildScrubberTimes");
  const scrubberIndexForValue = replayExport("scrubberIndexForValue");
  const scrubberValueForIndex = replayExport("scrubberValueForIndex");

  const times = buildScrubberTimes(samplePayload.timeline);
  assert.deepEqual(times, [0, 0, 0, 283, 283, 600, 1200.9, 1200.9]);
  assert.deepEqual(
    buildScrubberTimes([{ timeSec: 30 }, { timeSec: 10 }, { timeSec: null }, {}, null, { timeSec: "bad" }, { timeSec: -5 }, { timeSec: 45 }]),
    [30, 30, 30, 30, 30, 30, 30, 45],
    "times never run backwards and unknown times carry the last known time",
  );
  assert.deepEqual(buildScrubberTimes([]), []);
  assert.deepEqual(buildScrubberTimes(undefined), []);

  const indexAt = (value) => scrubberIndexForValue(value, times);
  assert.equal(indexAt(0), 0, "the far left is the first event, even before the game clock starts");
  assert.equal(indexAt("24"), 3, "the first event of the closest second wins");
  assert.equal(indexAt(36), 3);
  assert.equal(indexAt(37), 5);
  assert.equal(indexAt(50), 5);
  assert.equal(indexAt(74), 5);
  assert.equal(indexAt(76), 6);
  assert.equal(indexAt(99), 6);
  assert.equal(indexAt(100), 7, "the far right is the last event");
  assert.equal(indexAt(250), 7);
  assert.equal(indexAt(-20), 0);
  assert.equal(indexAt("not a number"), 0);

  assert.deepEqual(times.map((_, index) => scrubberValueForIndex(index, times)), [0, 0, 0, 24, 24, 50, 100, 100]);
  assert.equal(scrubberValueForIndex(99, times), 100);
  assert.equal(scrubberValueForIndex(-3, times), 0);

  const untimed = buildScrubberTimes([{}, {}, {}, {}, {}]);
  assert.deepEqual(untimed, [0, 0, 0, 0, 0]);
  assert.deepEqual([0, 12, 13, 50, 88, 100].map((value) => scrubberIndexForValue(value, untimed)), [0, 0, 1, 2, 4, 4]);
  assert.deepEqual(untimed.map((_, index) => scrubberValueForIndex(index, untimed)), [0, 25, 50, 75, 100]);

  for (const short of [[], [600]]) {
    assert.equal(scrubberIndexForValue(100, short), 0);
    assert.equal(scrubberValueForIndex(0, short), 0);
  }
});

test("playback controller seeks straight to an event index and pauses", () => {
  const cards = [0, 283, 600, 1200].map((timeSec) => new SmokeElement("article"));
  cards.forEach((card, index) => { card.dataset.timeSec = String([0, 283, 600, 1200][index]); });
  const intervals = new Map();
  const changes = [];
  const playback = createReplayPlayback({
    getCards: () => cards,
    container: new SmokeElement("div"),
    onActiveChange: (change) => changes.push(change.index),
    timers: {
      setInterval: (callback) => { intervals.set(intervals.size + 1, callback); return intervals.size; },
      clearInterval: (id) => intervals.delete(id),
    },
  });
  assert.equal(typeof playback.seekTo, "function", "replay-playback.mjs must expose seekTo(index)");

  playback.playTimeline();
  assert.equal(playback.getState().playing, true);
  assert.equal(playback.seekTo(2), true);
  assert.equal(playback.getState().playing, false);
  assert.equal(intervals.size, 0);
  assert.equal(playback.getState().activeIndex, 2);
  assert.equal(changes.at(-1), 2);
  assert.deepEqual(cards.map((card) => card.classList.contains("is-active")), [false, false, true, false]);
  assert.deepEqual(cards[2].scrollCalls.at(-1), { behavior: "instant", block: "nearest", inline: "center" });

  assert.equal(playback.seekTo(99), true);
  assert.equal(playback.getState().activeIndex, 3);
  assert.equal(playback.seekTo(-4), true);
  assert.equal(playback.getState().activeIndex, 0);
  assert.equal(playback.seekTo("soon"), false);
  assert.equal(playback.getState().activeIndex, 0);

  const empty = createReplayPlayback({ getCards: () => [] });
  assert.equal(empty.seekTo(1), false);
});

test("replay page binds the scrubber to playback and shows mm:ss on cards and mistake popups", async () => {
  replayExport("formatTime");
  const scrubber = smokeNode("#timeline-scrubber");
  const currentTime = smokeNode("#current-time");
  const totalTime = smokeNode("#total-time");
  const timeline = smokeNode("#grid-event-timeline");
  const activeIndex = () => timeline.children.findIndex((card) => card.classList.contains("is-active"));
  assert.equal(scrubber.disabled, true, "scrubber is disabled until a replay is loaded");

  await smokeNode("#load-sample-btn").dispatch("click");
  const cards = timeline.children;
  const result = smokeNode("#grid-replay-result");
  const coachToggle = smokeNode("#replay-coach-toggle");
  const analystToggle = smokeNode("#replay-analyst-toggle");
  const markerTrack = smokeNode("#replay-timeline-marker-track");
  assert.equal(result.dataset.replayMode, "coach", "loaded replays remain in Coach mode by default");
  assert.match(smokeNode("#replay-coach-verdict").textContent, /outcome is unverified/i);
  assert.equal(markerTrack.children.length, cards.length, "each visible timeline event gets a jump marker");
  await markerTrack.children[3].dispatch("click");
  assert.equal(activeIndex(), 3, "timeline markers seek through the existing playback controller");
  await analystToggle.dispatch("click");
  assert.equal(result.dataset.replayMode, "analyst");
  assert.equal(analystToggle.getAttribute("aria-pressed"), "true");
  await coachToggle.dispatch("click");
  assert.equal(result.dataset.replayMode, "coach");
  assert.equal(coachToggle.getAttribute("aria-pressed"), "true");
  scrubber.value = "0";
  await scrubber.dispatch("input");
  assert.equal(cards.length, 8);
  assert.deepEqual(
    cards.map((card) => findAllByClass(card, "event-card-time")[0].textContent),
    ["--:--", "--:--", "00:00", "04:43", "04:43", "10:00", "20:00", "20:00"],
    "every event card header shows mm:ss game time instead of raw seconds or ISO dates",
  );
  assert.deepEqual(timeline.scrollCalls.at(-1), { left: 0, behavior: "instant" }, "a newly loaded replay starts at its first event, matching the scrubber");
  assert.equal(scrubber.disabled, false);
  assert.equal(scrubber.value, "0");
  assert.equal(currentTime.textContent, "00:00");
  assert.equal(totalTime.textContent, "20:00");
  assert.equal(activeIndex(), 0);

  const mistakeHeading = smokeNode("#mistake-content").children[0].children[0].children[0].textContent;
  assert.match(mistakeHeading, /^early death · 04:43 · MID · medium confidence$/);

  scrubber.value = "24";
  await scrubber.dispatch("input");
  assert.equal(activeIndex(), 3, "dragging selects the event closest to the chosen time");
  assert.deepEqual(cards[3].scrollCalls.at(-1), { behavior: "instant", block: "nearest", inline: "center" });
  assert.equal(scrubber.value, "24");
  assert.equal(currentTime.textContent, "04:43");
  assert.equal(totalTime.textContent, "20:00");
  assert.equal(smokeNode("#mistake-overlay").hidden, false);
  const overlayHeading = smokeNode("#mistake-overlay-content").children[0].children[0].textContent;
  assert.match(overlayHeading, /^early death · 04:43 · MID · medium confidence$/);
  await scrubber.dispatch("change");

  scrubber.value = "60";
  await scrubber.dispatch("input");
  assert.equal(activeIndex(), 5);
  assert.equal(scrubber.value, "60", "the thumb stays where the user dragged it");
  assert.equal(currentTime.textContent, "10:00");
  await scrubber.dispatch("change");

  await smokeNode("#timeline-step-back").dispatch("click");
  assert.equal(activeIndex(), 4);
  assert.equal(scrubber.value, "24", "stepping moves the scrubber to the active event");
  assert.equal(currentTime.textContent, "04:43");

  const realTimers = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  const intervals = new Map();
  let nextInterval = 1;
  globalThis.setInterval = (callback) => { intervals.set(nextInterval, callback); return nextInterval++; };
  globalThis.clearInterval = (id) => intervals.delete(id);
  const tick = () => { for (const callback of [...intervals.values()]) callback(); };
  try {
    await smokeNode("#timeline-play").dispatch("click");
    assert.equal(intervals.size, 1);
    tick();
    assert.equal(activeIndex(), 5);
    assert.equal(scrubber.value, "50", "the scrubber follows playback");
    assert.equal(currentTime.textContent, "10:00");

    scrubber.value = "0";
    await scrubber.dispatch("input");
    assert.equal(activeIndex(), 0);
    assert.equal(intervals.size, 0, "playback is held while the scrubber is dragged");
    assert.equal(currentTime.textContent, "00:00");
    scrubber.value = "100";
    await scrubber.dispatch("input");
    assert.equal(activeIndex(), 7);
    assert.equal(currentTime.textContent, "20:00");
    scrubber.value = "50";
    await scrubber.dispatch("input");
    await scrubber.dispatch("change");
    assert.equal(activeIndex(), 5);
    assert.equal(intervals.size, 1, "playback resumes from the new position when the drag ends");
    tick();
    assert.equal(activeIndex(), 6);
    assert.equal(scrubber.value, "100");
    assert.equal(currentTime.textContent, "20:00");
    tick();
    assert.equal(activeIndex(), 7);
    assert.equal(intervals.size, 0, "playback stops at the last event");

    await scrubber.dispatch("change");
    assert.equal(intervals.size, 0, "a release without a held playback does not start playing");
  } finally {
    globalThis.setInterval = realTimers.setInterval;
    globalThis.clearInterval = realTimers.clearInterval;
  }
});
