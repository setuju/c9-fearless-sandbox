import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import { renderStoryCharts } from "../public/story-charts.mjs";

const readProjectFile = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the published workflow guide exactly matches the repository AGENTS.md", async () => {
  const [repositoryGuide, publishedGuide] = await Promise.all([
    readProjectFile("../.junie/AGENTS.md"),
    readProjectFile("../public/story-guidelines.txt"),
  ]);
  assert.equal(publishedGuide, repositoryGuide.replace(/\n$/, ""));
});

test("the story describes the workflow and labels historical evidence honestly", async () => {
  const [html, itemSource, historySource, replaySource, repositoryGuide] = await Promise.all([
    readProjectFile("../public/story.html"),
    readProjectFile("../src/items.mjs"),
    readProjectFile("../src/gridHistory.mjs"),
    readProjectFile("../public/replay.js"),
    readProjectFile("../.junie/AGENTS.md"),
  ]);
  assert.match(html, /Built with JetBrains AI: <span>The Story of Sky's The Limit\.<\/span>/);
  for (const section of ["The System Prompt", "Architecture, before and after", "The DIKW Pipeline", "The Video-Style Timeline", "Data Integrity &amp; Sanitization", "The Agentic Refactor", "The AI workflow loop", "Evidence, with dates left out"]) {
    assert.ok(html.includes(section), `story page should include ${section}`);
  }
  for (const route of ["/", "/simulator", "/teams", "/replay", "/scenario", "/story"]) assert.ok(html.includes(`href="${route}"`));
  assert.match(html, /composite of recorded project tasks/);
  assert.match(html, /historical records from completed tasks/);
  assert.match(html, /145 passed, 1 failed/);
  assert.match(html, /154 unit tests and 11 Vercel tests passing/);
  assert.match(html, /163 passed · 0 failed/);
  assert.match(html, /Synthetic illustration only/);
  assert.match(html, /Respawn events show the correct player name/);
  assert.match(html, /Data Sanitization &amp; Context Resolution/);
  assert.match(html, /Item descriptions MUST NOT show raw &lt;mainText&gt; or &lt;attention&gt; text/);
  assert.match(html, /No raw fake data/);
  assert.match(itemSource, /export function formatItemDescription/);
  assert.match(historySource, /export function resolveRespawnPlayer/);
  assert.match(replaySource, /image\.onerror\s*=/);
  assert.ok(repositoryGuide.includes("After every task: run `npm test` and `npm run test:vercel`. Both must be green."));
});

class TestNode {
  constructor() {
    this.children = [];
    this.className = "";
    this.value = "";
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  set textContent(value) {
    this.children = [];
    this.value = String(value);
  }

  get textContent() {
    return this.children.length ? this.children.map((child) => child.textContent).join("") : this.value;
  }
}

function runStoryClient(source) {
  const nodes = new Map([
    ["#story-guide-output", new TestNode()],
    ["#story-guide-status", new TestNode()],
    ["#story-playback-source", new TestNode()],
    ["#story-playback-status", new TestNode()],
  ]);
  runInNewContext(source.script, {
    document: {
      querySelector: (selector) => nodes.get(selector),
      createElement: () => new TestNode(),
      createTextNode: (text) => ({ textContent: String(text) }),
    },
    fetch: async (url) => ({
      ok: url === "/story-guidelines.txt" || url === "/replay-playback.mjs",
      text: async () => url === "/story-guidelines.txt" ? source.guide : source.playback ?? "",
    }),
  });
  return new Promise((resolve) => setImmediate(() => resolve(nodes)));
}

test("guide highlighting uses text nodes and preserves all source text", async () => {
  const [script, guide] = await Promise.all([
    readProjectFile("../public/story.js"),
    readProjectFile("../public/story-guidelines.txt"),
  ]);
  const nodes = await runStoryClient({ script, guide });
  assert.equal(nodes.get("#story-guide-output").textContent, guide);
  assert.match(nodes.get("#story-guide-status").textContent, /Loaded 68 source lines/);
  assert.match(script, /createTextNode/);
  assert.doesNotMatch(script, /\.innerHTML\s*=/);
});

test("the playback example is loaded from the real controller as text", async () => {
  const [script, guide, playback] = await Promise.all([
    readProjectFile("../public/story.js"),
    readProjectFile("../public/story-guidelines.txt"),
    readProjectFile("../public/replay-playback.mjs"),
  ]);
  const nodes = await runStoryClient({ script, guide, playback });
  const expectedExcerpt = playback.match(/  function playTimeline\(\) \{[\s\S]*?\n  \}/)?.[0].trim();
  assert.equal(nodes.get("#story-playback-source").textContent, expectedExcerpt);
  assert.match(nodes.get("#story-playback-status").textContent, /Excerpt loaded from replay-playback\.mjs/);
  assert.match(script, /playbackOutput\.textContent = excerpt/);
  assert.doesNotMatch(script, /playbackOutput\.innerHTML/);
});

test("Story charts render both panels from explicitly synthetic sample data", async () => {
  const sample = JSON.parse(await readProjectFile("../public/sample-replay.json"));
  const nodes = new Map([
    ["#story-chart-status", new TestNode()],
    ["#story-gold-chart", new TestNode()],
    ["#story-gold-empty", Object.assign(new TestNode(), { hidden: true })],
    ["#story-objective-chart", new TestNode()],
    ["#story-objective-empty", Object.assign(new TestNode(), { hidden: true })],
  ]);
  const requests = [];
  const result = await renderStoryCharts({
    fetchImpl: async (path) => {
      requests.push(path);
      return { ok: true, json: async () => sample };
    },
    documentRef: { querySelector: (selector) => nodes.get(selector) },
    appendChart: (container, svg) => {
      container.svg = svg;
      return Boolean(svg);
    },
  });

  assert.equal(result, true);
  assert.deepEqual(requests, ["/sample-replay.json"]);
  assert.match(nodes.get("#story-chart-status").textContent, /Synthetic sample loaded/);
  assert.match(nodes.get("#story-gold-chart").svg, /Early-Game Gold Delta/);
  assert.match(nodes.get("#story-objective-chart").svg, /Observed Objective Trades/);
  assert.equal(nodes.get("#story-gold-empty").hidden, true);
  assert.equal(nodes.get("#story-objective-empty").hidden, true);
});

test("Story chart sample failures display an unavailable state instead of fabricated charts", async () => {
  const nodes = new Map([
    ["#story-chart-status", new TestNode()],
    ["#story-gold-chart", Object.assign(new TestNode(), { replaceChildren() { this.children = []; } })],
    ["#story-gold-empty", Object.assign(new TestNode(), { hidden: true })],
    ["#story-objective-chart", Object.assign(new TestNode(), { replaceChildren() { this.children = []; } })],
    ["#story-objective-empty", Object.assign(new TestNode(), { hidden: true })],
  ]);
  const result = await renderStoryCharts({
    fetchImpl: async () => ({ ok: false }),
    documentRef: { querySelector: (selector) => nodes.get(selector) },
    appendChart: () => assert.fail("Charts must not render without the sample"),
  });

  assert.equal(result, false);
  assert.match(nodes.get("#story-chart-status").textContent, /Sample unavailable/);
  assert.equal(nodes.get("#story-gold-empty").hidden, false);
  assert.match(nodes.get("#story-gold-empty").textContent, /could not be loaded/);
});

test("untrusted-looking guide text stays literal while code tokens receive highlighting", async () => {
  const script = await readProjectFile("../public/story.js");
  const guide = "## <img src=x onerror=alert(1)>\n- Run `npm test`";
  const nodes = await runStoryClient({ script, guide });
  const output = nodes.get("#story-guide-output");
  assert.equal(output.textContent, guide);
  const classes = [];
  const collectClasses = (node) => {
    if (node.className) classes.push(node.className);
    for (const child of node.children ?? []) collectClasses(child);
  };
  collectClasses(output);
  assert.ok(classes.includes("story-code-token"));
  assert.ok(classes.includes("story-markdown-token"));
});