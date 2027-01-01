import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const [html, replaySource, chartSource] = await Promise.all([
  readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
  readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
  readFile(new URL("../public/replay-charts.mjs", import.meta.url), "utf8"),
]);

function functionSource(source, name) {
  const declaration = source.match(new RegExp(`^(?:export )?function ${name}\\([^\\n]*\\) \\{\\n[\\s\\S]*?^\\}\\n`, "m"));
  assert.ok(declaration, `Expected ${name}() to be declared`);
  return declaration[0].replace(/^export /, "");
}

function loadBriefingGenerator() {
  const definitions = ["gameSeconds", "formatTime", "formatMistakeEvidence", "formatBriefingMetric", "briefingEnrichmentLabel", "generateTacticalBriefing"]
    .map((name) => functionSource(replaySource, name))
    .join("\n");
  return new Function(`${definitions}\nreturn generateTacticalBriefing;`)();
}

function loadMarkdownDownloader() {
  const declaration = functionSource(replaySource, "downloadMarkdownFile");
  return new Function(`${declaration}\nreturn downloadMarkdownFile;`)();
}

function loadObjectiveTimingBuilder() {
  const definitions = ["finiteNonNegative", "majorObjectiveLabel", "buildMajorObjectiveTimings"]
    .map((name) => functionSource(chartSource, name))
    .join("\n");
  return new Function(`${definitions}\nreturn buildMajorObjectiveTimings;`)();
}

test("Replay exposes the tactical briefing download beside playback controls", () => {
  const controls = html.match(/<div class="timeline-playback"[\s\S]*?<\/div>/)?.[0] ?? "";
  assert.match(controls, /id="download-tactical-briefing"/);
  assert.match(controls, /Download Tactical Briefing \(\.md\)/);
  assert.match(replaySource, /elements\.briefingDownload\.addEventListener\("click", downloadTacticalBriefing\)/);
  assert.match(replaySource, /activeReplayPayload = payload;/);
  assert.match(replaySource, /objectiveTimings: buildMajorObjectiveTimings\(activeReplayPayload\.timeline\)/);
});

test("briefing Markdown includes verified match info, humanized top mistakes and chart objective timings", () => {
  const generateTacticalBriefing = loadBriefingGenerator();
  const buildMajorObjectiveTimings = loadObjectiveTimingBuilder();
  const objectiveTimings = buildMajorObjectiveTimings([
    { kind: "objective", type: "player-completed-slayBaronNashor", timeSec: 1560 },
    { kind: "objective", type: "player-completed-slayMountainDrake", timeSec: 360 },
    { kind: "objective", type: "player-completed-slayRiftHerald", timeSec: 600 },
    { kind: "objective", type: "player-completed-slayBaronNashor", timeSec: -1 },
  ]);
  assert.deepEqual(objectiveTimings, [
    { label: "Drake", timeSec: 360 },
    { label: "Baron", timeSec: 1560 },
  ]);
  const markdown = generateTacticalBriefing({
    game: {
      teams: [{ name: "Cloud9 Kia" }, { name: "Karmine Corp" }],
      outcomeVerified: true,
      winner: { name: "Cloud9 Kia" },
    },
    mistakes: [
      { type: "isolated_death", timeSec: 283, evidence: { killerId: "24908", distanceUnits: 621 } },
      { type: "objective_trade", timeSec: 600, evidence: { objectiveType: "Baron" } },
      { type: "late_death", timeSec: 900, evidence: { killerId: "42" } },
      { type: "not_in_top_three", timeSec: 1200, evidence: { killerId: "99" } },
    ],
    objectiveTimings,
  });

  assert.match(markdown, /## Match Info[\s\S]*Teams: Cloud9 Kia vs Karmine Corp/);
  assert.match(markdown, /Winner: Cloud9 Kia/);
  assert.match(markdown, /## Top 3 Mistakes/);
  assert.match(markdown, /Player was killed by an enemy from 621 units away\./);
  assert.match(markdown, /Enemy secured Baron uncontested\./);
  assert.doesNotMatch(markdown, /not_in_top_three|\{"killerId"/);
  assert.match(markdown, /## Key Objective Timings[\s\S]*06:00.*Drake[\s\S]*26:00.*Baron/);
  assert.match(markdown, /## Coach's Note/);

  const missingWinner = generateTacticalBriefing({
    game: { teams: [{ id: "blue", name: "Cloud9 Kia" }, { id: "red", name: "Karmine Corp" }], outcomeVerified: true },
  });
  assert.match(missingWinner, /Winner: Winner unavailable/);

  const enriched = generateTacticalBriefing({
    game: { teams: [{ name: "Blue side" }, { name: "Red side" }], outcomeVerified: false },
    mistakes: [],
    objectiveTimings: [],
    timeline: [{ sequenceNumber: 11, kind: "combat" }],
    telemetry: {
      frames: [
        { sequenceNumber: 10, players: [{ side: "blue", money: 900, netWorth: 4000, loadoutValue: 300, positionObserved: true, events: [] }, { side: "red", money: 700, netWorth: 3500, loadoutValue: 250, positionObserved: true, events: [] }], events: [] },
        { sequenceNumber: 11, players: [{ side: "blue", money: 1200, netWorth: 5000, loadoutValue: 400, positionObserved: true }, { side: "red", money: 800, netWorth: 4200, loadoutValue: 300, positionObserved: true }], events: [{ kind: "structure" }] },
      ],
      coverage: { coordinateCoveragePct: 100, observedSamples: 4, playerSamples: 4, sequenceGaps: [] },
      briefing: { structuresLost: { blue: 1, red: 0 } },
      wrong: { visibleIssues: [{ side: "blue", label: "Blue held unspent gold." }] },
    },
    enrichment: { hasRiotIds: false },
  });
  assert.match(enriched, /Parsed GRID frames: 2/);
  assert.match(enriched, /BLUE: gold 1,200 · net worth 5,000 · loadout 400/);
  assert.match(enriched, /gold 400 · net worth 800 · loadout 100/);
  assert.match(enriched, /Rule-based GRID cue \(blue\): Blue held unspent gold/);
  assert.match(enriched, /GRID parsed · No Riot ID \\\(optional MCP lookup unavailable\\\)/);
  assert.doesNotMatch(enriched, /Unverified \/ absent in feed/);

  const missingCoverage = generateTacticalBriefing({
    game: { outcomeVerified: false },
    timeline: [{ sequenceNumber: 3 }],
    telemetry: { frames: [{ sequenceNumber: 3, players: [{ side: "blue", money: 100 }] }], coverage: {} },
  });
  assert.match(missingCoverage, /Player coordinate coverage: Unverified \/ absent in feed/);
  assert.doesNotMatch(missingCoverage, /absent in feed%/);
});

test("briefing download creates a Markdown Blob and clicks tactical-briefing.md", () => {
  const downloadMarkdownFile = loadMarkdownDownloader();
  const markdown = loadBriefingGenerator()({
    game: { teams: [{ name: "Cloud9 Kia" }, { name: "Karmine Corp" }], outcomeVerified: false },
    mistakes: [],
    objectiveTimings: [],
  });
  const clicked = [];
  const appended = [];
  const revoked = [];
  class SmokeBlob {
    constructor(parts, options) {
      this.parts = parts;
      this.type = options.type;
    }
  }
  const platform = {
    Blob: SmokeBlob,
    URL: {
      createObjectURL(blob) {
        this.createdBlob = blob;
        return "blob:briefing";
      },
      revokeObjectURL(url) {
        revoked.push(url);
      },
    },
    setTimeout(callback, delay) {
      assert.equal(delay, 0);
      callback();
    },
    document: {
      body: { append: (link) => appended.push(link) },
      createElement(tag) {
        assert.equal(tag, "a");
        return {
          click() { clicked.push(this); },
          remove() { this.removed = true; },
        };
      },
    },
  };

  downloadMarkdownFile(markdown, platform);

  const blob = platform.URL.createdBlob;
  assert.ok(blob instanceof SmokeBlob);
  assert.equal(blob.parts.join(""), markdown);
  assert.match(blob.parts.join(""), /## Coach's Note/);
  assert.match(blob.type, /^text\/markdown/);
  assert.equal(appended.length, 1);
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0].download, "tactical-briefing.md");
  assert.equal(clicked[0].href, "blob:briefing");
  assert.equal(clicked[0].removed, true);
  assert.deepEqual(revoked, ["blob:briefing"]);
});