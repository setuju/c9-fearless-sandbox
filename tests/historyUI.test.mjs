import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildGridReplayGames, buildUploadedReplay, decodeGridFile, parseGridJsonl } from "../public/history-upload.mjs";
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
  const splash = findByClass(result, "event-card-splash");
  assert.match(splash.src, /Varus_0\.jpg/);
  assert.equal(splash.alt, "");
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
  assert.equal(findByClass(grid.children[0], "event-card-item-name").textContent, "Black Cleaver");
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
  const background = findAllByClass(outside, "event-card-minimap")[0].children[0].children[0];
  assert.equal(background.attributes.fill, "#10241d");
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
    totalMoneyEarned: 15234,
    netWorth: 11122,
    currentHealth: 2099,
    alive: true,
    respawnClock: { seconds: 0 },
    inventory: Array.from({ length: 21 }, (_, index) => ({ id: `uuid-${index}`, name: `Item ${index + 1}` })),
  }, role: "BOT", side: "blue", player: "sajed", character: "Varus" });
  assert.equal(findAllByClass(result, "event-card-item").length, 21);
  assert.match(result.textContent, /Gold614/);
  assert.match(result.textContent, /Total Earned15,234/);
  assert.match(result.textContent, /Net Worth11,122/);
  assert.match(result.textContent, /HP2,099/);
  assert.equal(findByClass(result, "event-card-side").dataset.side, "blue");
  assert.equal(findByClass(result, "event-card-role").textContent, "BOT");
  assert.equal(findByClass(result, "event-card-alive").textContent, "ALIVE");
  assert.equal(findAllByClass(result, "event-card-item-name").length, 21);
  assert.ok(findByClass(result, "event-card-items").className.includes("is-dense"));
  assert.doesNotMatch(result.textContent, /inventory:|respawnClock|money:|loadoutValue:|netWorth:/);
});

test("replay timeline is a card container with no raw JSON renderer or tiny type", async () => {
  const [html, script, styles, server, vercelText] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  ]);
  const vercel = JSON.parse(vercelText);
  assert.match(html, /<div id="grid-event-timeline" class="grid-event-timeline" data-full-zst-window="true"><\/div>/);
  assert.match(html, /id="replay-highlights-toggle"[^>]*>Highlights<\/button>/);
  assert.match(html, /id="replay-full-zst-toggle"[^>]*>Full ZST<\/button>/);
  assert.match(html, /id="full-zst-side-filter"/);
  assert.match(html, /id="full-zst-lane-filter"/);
  assert.match(script, /const replayViewState = \{[\s\S]*mode: "highlights"/);
  assert.match(script, /sequenceCursor/);
  assert.match(script, /function seekToSequence\(sequenceNumber\)/);
  assert.match(script, /filterTimelineEvents\(replayTimeline, readEventFilters\(\)\)/);
  assert.match(styles, /content-visibility:\s*auto/);
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=DM\+Mono/);
  const replayRenderer = script.match(/async function renderGridReplay\(payload\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(replayRenderer);
  assert.doesNotMatch(replayRenderer, /JSON\.stringify/);
  assert.match(replayRenderer, /renderTimeline\(\)/);
  const timelineRenderer = script.match(/\nfunction renderTimeline\(\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(timelineRenderer);
  assert.doesNotMatch(timelineRenderer, /JSON\.stringify/);
  assert.match(timelineRenderer, /timeline\.map\(\(event\) => timelineCard\(event\)\)/);
  const cardRenderer = script.match(/\nfunction timelineCard\(event\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(cardRenderer);
  assert.doesNotMatch(cardRenderer, /JSON\.stringify/);
  assert.match(cardRenderer, /renderEventCard\(event, \{/);
  assert.match(styles, /--accent:\s*#00AEEF/i);
  assert.doesNotMatch(styles, /#c4f45b/i);
  assert.match(styles, /\.grid-event-timeline\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*row;[^}]*overflow-x:\s*auto;[^}]*scroll-snap-type:\s*x mandatory/s);
  assert.match(styles, /\.grid-replay-result\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  assert.match(styles, /\.event-card\s*\{[^}]*min-width:\s*0;[^}]*min-height:\s*clamp\(/s);
  assert.doesNotMatch(styles, /\.event-card\s*\{[^}]*aspect-ratio:/s);
  assert.doesNotMatch(styles, /contain-intrinsic-size:\s*0\s+640px/);
  assert.match(styles, /\.timeline-filter\[open\]\s*\{[^}]*flex-basis:\s*100%/s);
  assert.match(styles, /\.timeline-filter-menu\s*\{[^}]*position:\s*relative/);
  assert.match(styles, /\.grid-event-timeline::-webkit-scrollbar/);
  assert.match(styles, /\.event-card-body\s*\{[^}]*grid-template-columns:\s*repeat\(12,/s);
  assert.match(styles, /\.event-card-splash\s*\{[^}]*object-fit:\s*cover/s);
  assert.match(styles, /Space Grotesk/);
  assert.match(styles, /\.grid-event-timeline\s+\.event-card-title\s*\{[^}]*font:\s*700[^;]*"Space Grotesk"/s);
  assert.match(styles, /DM Mono/);
  assert.match(styles, /rgba\(200,\s*170,\s*110,\s*\.35\)/i);
  assert.match(server, /style-src 'self' https:\/\/fonts\.googleapis\.com; font-src 'self' https:\/\/fonts\.gstatic\.com/);
  const contentSecurityPolicy = vercel.headers.flatMap((rule) => rule.headers).find(({ key }) => key === "Content-Security-Policy")?.value ?? "";
  assert.match(contentSecurityPolicy, /style-src 'self' https:\/\/fonts\.googleapis\.com; font-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.doesNotMatch(styles, /\.grid-timeline-event[^}]*font-size:\s*[89]px/i);
  const cardRules = styles.split("\n").filter((line) => /^\s*\.event-card(?:-|\s|:)/.test(line));
  for (const line of cardRules) {
    for (const match of line.matchAll(/font-size:\s*(\d+)px|font:\s*[^;]*?\s(\d+)px/g)) {
      const size = Number(match[1] ?? match[2]);
      assert.ok(size >= 13 || (size === 12 && line.includes(".event-card-item-name")), `event-card data font must be >=13px except 12px item labels: ${line}`);
    }
  }
  assert.match(server, /\["\/replay\.js", \["replay\.js"/);
  assert.match(server, /\["\/replay-playback\.mjs", \["replay-playback\.mjs"/);
  assert.match(server, /\["\/history-timeline\.mjs", \["history-timeline\.mjs"/);
  assert.match(html, /id="telemetry-diagnostics"[^>]*>\s*<summary>Telemetry diagnostics/s);
  assert.match(script, /GRID parsed · No Riot ID \(optional MCP lookup unavailable\)/);
  assert.match(script, /function renderTelemetryUnavailable\(message\)/);
  assert.match(script, /No parsed GRID telemetry matches the active replay/);
  assert.match(script, /function gameCatalogLabel\(entry, index\)[\s\S]*?frames`/);
});

test("target routes declare shared slider strips and static pages retain the mobile shell contract", async () => {
  const [simulator, replay, teams, intel, history, styles, server] = await Promise.all([
    readFile(new URL("../public/simulator.html", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/teams.html", import.meta.url), "utf8"),
    readFile(new URL("../public/intel.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
  ]);
  for (const [route, html] of Object.entries({ simulator, replay, teams, intel, history })) {
    assert.match(html, /data-slider/, `${route} declares a slider root`);
    assert.match(html, /data-slider-track/, `${route} declares a slider track`);
  }
  assert.match(styles, /overflow-x:\s*clip/);
  assert.match(styles, /scroll-snap-type:\s*x mandatory/);
  assert.match(styles, /@media \(pointer: fine\) and \(prefers-reduced-motion: no-preference\)/);
  assert.match(styles, /@supports not \(overflow-x: clip\)/);
  assert.match(styles, /env\(safe-area-inset-bottom\)/);
  assert.match(server, /\["\/slider\.js", \["slider\.js"/);
});

test("replay page exposes accessible playback controls and a dismissible mistake panel", async () => {
  const html = await readFile(new URL("../public/replay.html", import.meta.url), "utf8");
  for (const id of ["timeline-play", "timeline-pause", "timeline-step-back", "timeline-step-forward", "timeline-speed", "show-what-went-wrong", "mistake-overlay", "mistake-overlay-close"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /option value="1"[^>]*>1x/);
  assert.match(html, /option value="2"[^>]*>2x/);
});

test("replay summary renders responsive gold and objective SVG chart containers", async () => {
  const [html, script, styles, server] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
  ]);
  assert.ok(html.indexOf('id="replay-summary"') > html.indexOf('id="grid-event-timeline"'));
  for (const id of ["replay-gold-chart", "replay-gold-empty", "replay-objective-chart", "replay-objective-empty"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /Match Summary &amp; Charts/);
  assert.match(script, /from "\.\/replay-charts\.mjs"/);
  assert.match(script, /Insufficient Data/);
  assert.match(script, /Player net worth and position tracks are not substituted/);
  assert.match(styles, /\.replay-chart-svg\s*\{[^}]*width:\s*100%/);
  assert.match(styles, /\.replay-chart-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  assert.match(server, /\["\/replay-charts\.mjs", \["replay-charts\.mjs", "text\/javascript; charset=utf-8"\]\]/);
});

test("replay upload and sample controls are separate from the scenario page", async () => {
  const [html, scenario] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="grid-file-upload"[^>]*type="file"[^>]*accept="\.zst,\.jsonl"/);
  assert.match(html, /id="load-sample-btn"[^>]*>Load Sample Replay<\/button>/);
  assert.match(html, /— OR —/);
  assert.match(html, /Upload a GRID series file \(\.jsonl\.zst\) to reconstruct\./);
  assert.match(html, /id="grid-game-select"/);
  assert.match(html, /id="grid-event-timeline"/);
  assert.doesNotMatch(scenario, /grid-file-upload|load-sample-btn|grid-event-timeline|grid-game-select/);
  assert.match(scenario, /id="setup-view"/);
});

test("replay local dataset block is a collapsible details panel placed below the upload and sample controls", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
  ]);
  const detailsIndex = html.indexOf('<details id="grid-replay-details"');
  assert.ok(detailsIndex > 0);
  assert.ok(html.indexOf('id="grid-file-upload"') < detailsIndex);
  assert.ok(html.indexOf('id="load-sample-btn"') < detailsIndex);
  assert.doesNotMatch(html, /<details id="grid-replay-details"[^>]*\sopen[\s>]/);
  assert.match(html, /<summary class="grid-replay-summary">[\s\S]*?id="grid-replay-title">Historical game reconstruction<\/h2>/);
  assert.match(script, /elements\.replayDetails\.open = Boolean\(status\.available\);/);
});

test("replay panel uses navy and gold styling with a splash fallback for event cards", async () => {
  const [styles, timeline] = await Promise.all([
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../public/history-timeline.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(styles, /#grid-replay\s*\{[^}]*linear-gradient\(145deg,\s*#0b1522,\s*#060c14\)/s);
  assert.match(styles, /#grid-replay\s*\{[^}]*border-color:\s*#1f3a56/s);
  assert.match(styles, /#grid-replay \.grid-replay-summary\s*\{[^}]*list-style:\s*none;/s);
  assert.match(styles, /#grid-replay \.grid-replay-summary::-webkit-details-marker\s*\{\s*display:\s*none;/);
  assert.match(styles, /#grid-replay \.grid-replay-summary h2\s*\{[^}]*color:\s*(?:var\(--gold\)|#c8aa6e)/is);
  assert.match(styles, /\.grid-replay-summary-copy\s*\{/);
  assert.match(styles, /\.event-card\s*\{[^}]*min-width:\s*0;[^}]*min-height:\s*clamp\(/s);
  assert.doesNotMatch(styles, /\.event-card\s*\{[^}]*aspect-ratio:/s);
  assert.match(styles, /\.event-card\.is-splash-missing\s*\{/);
  assert.match(styles, /\.event-card\.is-splash-missing\s*>\s*\.event-card-splash\s*\{\s*display:\s*none;/);
  assert.match(styles, /\.event-card\.is-splash-missing::before\s*\{[^}]*#0b1522/s);
  assert.match(timeline, /splash\.addEventListener\("error", \(\) => card\.classList\.add\("is-splash-missing"\), \{ once: true \}\);/);
  assert.ok(timeline.indexOf('splash.addEventListener("error"') < timeline.indexOf("splash.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/"));
});

test("uploaded GRID events are grouped by game references without mixing games", () => {
  const jsonl = [
    {
      seriesId: "series-1",
      sequenceNumber: 1,
      occurredAt: "2025-03-01T00:00:01.000Z",
      events: [{
        type: "team-picked-character",
        actor: { type: "team", state: { side: "blue" } },
        target: { type: "character", state: { name: "Aatrox" } },
        seriesStateDelta: { games: [{ id: "game-a", sequenceNumber: 1 }] },
      }],
    },
    {
      seriesId: "series-1",
      sequenceNumber: 2,
      occurredAt: "2025-03-01T00:00:02.000Z",
      events: [{
        type: "player-killed-player",
        actor: { type: "player", state: { id: "player-a", name: "Blue Player", side: "blue", game: { id: "game-a", clock: "00:03:00" } } },
        target: { type: "player", state: { name: "Red Player" } },
      }],
    },
    {
      seriesId: "series-1",
      sequenceNumber: 3,
      occurredAt: "2025-03-01T00:00:03.000Z",
      events: [{
        type: "team-banned-character",
        actor: { type: "team", state: { side: "red" } },
        target: { type: "character", state: { name: "Ahri" } },
        seriesStateDelta: { games: [{ id: "game-b", sequenceNumber: 2 }] },
      }],
    },
  ].map(JSON.stringify).join("\n");
  const envelopes = parseGridJsonl(jsonl);
  const games = buildGridReplayGames(envelopes);
  assert.equal(games.length, 2);
  assert.deepEqual(games.map(({ gameId, timeline }) => [gameId, timeline.length]), [["game-a", 2], ["game-b", 1]]);
  assert.equal(games[0].timeline[0].kind, "draft");
  assert.equal(games[0].timeline[1].kind, "combat");
  assert.equal(buildUploadedReplay(games[0]).game.outcomeVerified, false);
});

test("uploaded JSONL rejects empty, malformed, and structurally invalid input", () => {
  assert.throws(() => parseGridJsonl(" \n"), /empty|no GRID events/i);
  assert.throws(() => parseGridJsonl("{broken"), /line 1/i);
  assert.throws(() => parseGridJsonl('{"events":[]}'), /no GRID events/i);
});

test("browser file decoder accepts JSONL and decompresses a Zstandard raw-block frame", async () => {
  const contents = '{"seriesId":"series-1","sequenceNumber":1,"events":[]}';
  const bytes = new TextEncoder().encode(contents);
  const frame = new Uint8Array(4 + 2 + 3 + bytes.length);
  frame.set([0x28, 0xb5, 0x2f, 0xfd, 0x20, bytes.length], 0);
  const blockHeader = (bytes.length << 3) | 1;
  frame.set([blockHeader & 0xff, (blockHeader >> 8) & 0xff, (blockHeader >> 16) & 0xff], 6);
  frame.set(bytes, 9);
  assert.equal(await decodeGridFile("series.jsonl", bytes), contents);
  assert.equal(await decodeGridFile("series.jsonl.zst", frame), contents);
  await assert.rejects(decodeGridFile("series.jsonl.zst", new Uint8Array([0, 1, 2])), /decompress/i);
});

test("sample replay is pre-parsed, synthetic, and explicitly outcome-unverified", async () => {
  const [sampleText, server] = await Promise.all([
    readFile(new URL("../public/sample-replay.json", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
  ]);
  const sample = JSON.parse(sampleText);
  assert.equal(sample.game.outcomeVerified, false);
  assert.equal(sample.timeline.length, 20);
  assert.equal(sample.goldSnapshots.length, 5);
  assert.match(sample.goldSnapshotSource, /synthetic/i);
  assert.deepEqual(sample.analysis.byTeam, []);
  assert.match(sample.analysis.limitations.join(" "), /synthetic|empirical rate/i);
  assert.match(server, /\["\/sample-replay\.json", \["sample-replay\.json", "application\/json; charset=utf-8"\]\]/);
  assert.match(server, /\["\/fzstd\.mjs", \["fzstd\.mjs", "text\/javascript; charset=utf-8"\]\]/);
});
test("uploaded respawn events resolve the player from the event or the closest prior kill", () => {
  const game = { id: "game-1", sequenceNumber: 1 };
  const gameActor = { type: "game", state: { id: "game-1", sequenceNumber: 1 } };
  const line = (sequenceNumber, occurredAt, event) => JSON.stringify({
    sequenceNumber,
    occurredAt,
    events: [{ ...event, seriesStateDelta: { games: [game] } }],
  });
  const kill = (victim) => ({
    type: "player-killed-player",
    actor: { type: "player", state: { id: "killer", name: "Killer", side: "blue" } },
    target: { type: "player", state: { id: victim.id, name: victim.name, side: "red", game: { alive: false, currentHealth: 0 } } },
  });
  const [uploaded] = buildGridReplayGames(parseGridJsonl([
    line(1, "2025-01-25T17:00:00.000Z", kill({ id: "victim-1", name: "Humanoid" })),
    line(2, "2025-01-25T17:00:11.000Z", {
      type: "game-respawned-player",
      actor: gameActor,
      target: { type: "player", state: { id: "victim-1", name: "Humanoid", side: "red", game: { alive: true, currentHealth: 932 } } },
    }),
    line(3, "2025-01-25T17:00:12.000Z", { type: "game-respawned-player", actor: gameActor }),
    line(4, "2025-01-25T17:01:00.000Z", kill({ id: "victim-2", name: "Oscarinin" })),
    line(5, "2025-01-25T17:01:30.000Z", { type: "game-respawned-player", actor: gameActor }),
    line(6, "2025-01-25T17:02:00.000Z", kill({ id: "victim-1", name: "Humanoid" })),
    line(7, "2025-01-25T17:03:01.000Z", { type: "game-respawned-player", actor: gameActor }),
  ].join("\n")));
  const respawns = uploaded.timeline.filter((event) => event.kind === "respawn");
  assert.deepEqual(respawns.map((event) => [event.label, event.player, event.playerContext]), [
    ["Humanoid respawned", "Humanoid", "event"],
    ["Respawn · Context unavailable", null, "unavailable"],
    ["Oscarinin respawned · inferred", "Oscarinin", "inferred"],
    ["Respawn · Context unavailable", null, "unavailable"],
  ]);
  assert.equal(respawns[0].side, "red");
  assert.equal(respawns[0].stats.alive, true);
  assert.equal(respawns[0].stats.currentHealth, 932);
  assert.deepEqual(respawns[2].stats, {});
  assert.match(respawns[2].coachCue, /inferred from the closest recorded kill within the previous 60 seconds/);
  assert.match(respawns[1].coachCue, /^Context unavailable/);
  assert.ok(respawns.every((event) => /no outcome or empirical rate has been verified/.test(event.coachCue)));
});

test("player card names missing context explicitly and labels inferred players", () => {
  const missing = card({ kind: "respawn", label: "Respawn · Context unavailable", player: null, playerContext: "unavailable", stats: {} });
  assert.equal(findByClass(missing, "event-card-player-name").textContent, "Player data unavailable (context missing)");
  assert.equal(findByClass(missing, "event-card-player-context"), null);
  assert.doesNotMatch(missing.textContent, /Player unavailable/);

  const withoutName = card({ kind: "combat", player: null, stats: { netWorth: 1200 } });
  assert.equal(findByClass(withoutName, "event-card-player-name").textContent, "Player data unavailable (context missing)");

  const inferred = card({ kind: "respawn", player: "Humanoid", playerContext: "inferred", stats: {} });
  assert.equal(findByClass(inferred, "event-card-player-name").textContent, "Humanoid");
  assert.equal(findByClass(inferred, "event-card-player-context").textContent, "Inferred from prior kill");

  const observed = card({ kind: "respawn", player: "Humanoid", playerContext: "event", stats: { alive: true } });
  assert.equal(findByClass(observed, "event-card-player-context"), null);
  assert.equal(findByClass(observed, "event-card-alive").textContent, "ALIVE");
  assert.equal(card({ kind: "result", stats: {} }).textContent.includes("context missing"), false);
});
