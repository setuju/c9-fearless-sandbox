import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";

test("landing hub, simulator, scenario, and replay have working navigation and accessible controls", async () => {
  const [hub, simulator, history, replay, scenario, simulatorClient, historyClient, replayClient, scenarioClient, server, vercel] = await Promise.all([
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/simulator.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.html", import.meta.url), "utf8"),
    readFile(new URL("../public/scenario.html", import.meta.url), "utf8"),
    readFile(new URL("../public/simulator.js", import.meta.url), "utf8"),
    readFile(new URL("../public/history.js", import.meta.url), "utf8"),
    readFile(new URL("../public/replay.js", import.meta.url), "utf8"),
    readFile(new URL("../public/scenario.js", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  ]);

  assert.match(hub, /<h1 id="landing-title">Fearless Draft<br><span>Coaching Platform<\/span><\/h1>/);
  assert.match(hub, /Data<\/strong> to <strong>Information<\/strong>.*<strong>Knowledge<\/strong>.*<strong>Wisdom<\/strong>/s);
  assert.match(hub, /class="landing-hero-art" role="img" aria-label="The coaching process/);
  assert.match(hub, /href="\/" class="nav-link" aria-current="page">Home/);
  assert.match(hub, /href="\/simulator" class="nav-link">Simulator/);
  assert.match(hub, /href="\/simulator" aria-label="Simulator:/);
  assert.match(hub, /href="\/teams" aria-label="Team Intelligence:/);
  assert.match(hub, /href="\/replay" aria-label="GRID Replay:/);
  assert.match(hub, /href="\/scenario" aria-label="Scenario Setup:/);
  assert.match(hub, /href="\/story">Workflow Story/);
  assert.match(simulator, /href="\/" class="nav-link">Home/);
  assert.match(simulator, /href="\/simulator" class="nav-link" aria-current="page">Simulator/);
  assert.match(simulator, /href="\/teams" class="nav-link">Teams/);
  assert.match(history, /href="\/" class="nav-link">Home/);
  assert.match(history, /href="\/replay" class="nav-link">Replay/);
  assert.match(history, /href="\/teams" class="nav-link">Teams/);
  assert.match(history, /href="\/scenario" class="nav-link">Scenario/);
  assert.match(scenario, /href="\/scenario" class="nav-link" aria-current="page">Scenario/);
  assert.match(scenario, /id="scenario-game-select"/);
  assert.match(scenario, /Preparing against:<\/strong> <span id="scenario-opponent">Karmine Corp/);
  assert.match(scenario, /id="enter-scenario"[^>]*disabled>Enter the room/);
  assert.match(scenario, /src="\/scenario\.js"/);
  assert.doesNotMatch(history, /id="game-select"|id="start-button"/);
  assert.match(history, /href="\/scenario"[^>]*>Open Scenario Setup/);
  assert.match(simulator, /id="play-blue"/);
  assert.match(simulator, /id="play-red"/);
  assert.match(simulator, /id="intent-escort"/);
  assert.match(simulator, /id="intent-lane"/);
  assert.match(simulator, /id="intent-playstyle"/);
  assert.match(simulator, /id="intent-alignment-score"/);
  assert.ok(simulator.indexOf('id="play-blue"') < simulator.indexOf('id="intent-title"'));
  assert.ok(simulator.indexOf('id="intent-title"') < simulator.indexOf('id="mode-gamemaster"'));
  assert.match(simulator, /id="live-projection"[^>]*hidden/);
  assert.match(simulator, /id="live-draft-pct"/);
  assert.match(simulator, /id="live-conflict"/);
  assert.match(simulator, /id="mode-gamemaster"[^>]*>GameMaster/);
  assert.match(simulator, /id="mode-manual"[^>]*>Manual Draftpick/);
  assert.match(simulator, /id="fearless-mode"[\s\S]*value="hard"[\s\S]*value="soft"/);
  assert.match(simulator, /id="fearless-series-status"/);
  assert.match(simulator, /id="post-draft-analysis"[^>]*hidden/);
  assert.match(simulator, /id="analysis-draft-source"/);
  assert.match(simulator, /id="analysis-items-source"/);
  assert.match(simulator, /id="analysis-gank-source"/);
  assert.match(simulator, /Support gameplay escort/);
  assert.match(simulatorClient, /projectionSources\?\.draftWinPct\?\.source/);
  assert.match(simulatorClient, /Heuristic draft-only fallback/);
  assert.match(simulatorClient, /mode: selectedMode/);
  assert.match(simulatorClient, /fearlessMode: elements\.fearlessMode\.value/);
  assert.match(simulatorClient, /previousGames: fearlessSeriesGames\.map/);
  assert.match(simulatorClient, /availabilityBySide/);
  assert.match(simulatorClient, /fearless-hard/);
  assert.match(simulatorClient, /GameMaster is evaluating available options/);
  assert.match(simulatorClient, /\/api\/simulator\/intent/);
  assert.match(simulatorClient, /\/api\/simulator\/preview/);
  assert.match(simulatorClient, /function renderLiveProjection/);
  assert.match(simulatorClient, /alignment\?\.conflicts/);
  assert.doesNotMatch(simulatorClient, /The AI is scoring|Opponent is thinking/);
  assert.match(simulator, /role="grid" aria-label="Available champions"/);
  assert.match(simulator, /role="dialog" aria-modal="true" aria-labelledby="item-detail-title"/);
  assert.match(history, /src="\/history\.js"/);
  assert.match(history, /href="\/" class="nav-link">Home/);
  assert.match(history, /id="setup-view"/);
  assert.doesNotMatch(history, /grid-file-upload|load-sample-btn|grid-event-timeline|grid-game-select/);
  assert.doesNotMatch(historyClient, /\/api\/grid\//);
  assert.match(replay, /href="\/replay" class="nav-link" aria-current="page">Replay/);
  assert.match(replay, /src="\/replay\.js"/);
  assert.match(replay, /id="grid-file-upload"/);
  assert.match(replay, /id="load-sample-btn"/);
  assert.match(replay, /id="grid-event-timeline"/);
  assert.match(replay, /id="mistake-analysis"[^>]*hidden/);
  assert.match(replayClient, /function renderMistakeAnalysis\(data\)/);
  assert.match(replayClient, /function renderWinCauses\(data\)/);
  assert.match(replayClient, /function renderWhatIf\(results\)/);
  assert.match(replayClient, /renderWhatIf\(data\.whatIf \?\? \[\]\)/);
  assert.match(replayClient, /window\.C9HistoryAnalysis/);
  assert.match(historyClient, /\/api\/forecast/);
  assert.match(replayClient, /\/api\/grid\/status/);
  assert.match(replayClient, /\/api\/grid\/games\//);
  assert.match(replayClient, /gridGames\.map\(\(game\) => \{[\s\S]*return option;/);
  assert.match(simulatorClient, /\/api\/simulator\/sessions/);
  assert.match(simulatorClient, /\/api\/simulator\/score/);
  assert.match(simulatorClient, /ArrowUp/);
  assert.match(simulatorClient, /navigator\.clipboard\.writeText/);
  assert.match(simulatorClient, /scenarioQuery\.has\("scenario"\)/);
  assert.match(simulatorClient, /scenario\?\.match/);
  assert.match(simulatorClient, /Number\.isSafeInteger\(gameNumber\)/);
  assert.match(simulatorClient, /Recorded game \$\{gameNumber\} is unavailable/);
  assert.match(simulatorClient, /await import\("\/history\.js"\)/);
  assert.match(simulatorClient, /if \(scenarioRequested\)[\s\S]*?else \{[\s\S]*?setSelectedSide\("blue"\)/);
  assert.match(historyClient, /void startRun\(Number\(scenarioMatch\[1\]\)\)/);
  assert.match(historyClient, /body: JSON\.stringify\(\{ gameNumber \}\)/);
  assert.match(scenarioClient, /window\.location\.assign\(`\/simulator\?scenario=\$\{encodeURIComponent\(scenario\)\}`\)/);
  assert.match(server, /\["\/", \["index\.html"/);
  assert.match(server, /\["\/index\.html", \["index\.html"/);
  assert.match(server, /\["\/simulator", \["simulator\.html"/);
  assert.match(server, /\["\/simulator\.html", \["simulator\.html"/);
  assert.match(server, /\["\/scenario", \["scenario\.html"/);
  assert.match(server, /\["\/scenario\.js", \["scenario\.js"/);
  assert.match(server, /\["\/history", \["history\.html"/);
  assert.match(server, /\["\/replay", \["replay\.html"/);
  assert.match(server, /\["\/replay\.js", \["replay\.js"/);
  assert.match(server, /\["\/teams", \["teams\.html"/);
  assert.match(vercel, /"source": "\/", "destination": "\/index\.html"/);
  assert.match(vercel, /"source": "\/simulator", "destination": "\/simulator\.html"/);
  assert.match(vercel, /"source": "\/scenario", "destination": "\/scenario\.html"/);
  assert.match(vercel, /"destination": "\/history\.html"/);
  assert.match(vercel, /"source": "\/replay", "destination": "\/replay\.html"/);
  assert.match(vercel, /"source": "\/teams", "destination": "\/teams\.html"/);
});

test("user-facing draft partner strings use GameMaster instead of AI", async () => {
  const publicDir = new URL("../public/", import.meta.url);
  const publicFiles = (await readdir(publicDir)).filter((file) => !["story.html", "methodology.html"].includes(file) && /\.(?:html|js)$/.test(file));
  const sourceFiles = [
    ...publicFiles.map((file) => join(publicDir.pathname, file)),
    new URL("../src/api.mjs", import.meta.url),
    new URL("../src/vercel-function.mjs", import.meta.url),
  ];
  const sources = await Promise.all(sourceFiles.map((path) => readFile(path, "utf8")));
  const staleLabels = sources.flatMap((source) => source.match(/["'][^"']*\bAI\b[^"']*["']/g) ?? []);
  assert.deepEqual(staleLabels, []);
});

test("simulator preview cache evicts failed requests so they can be retried", async () => {
  const [simulator, simulatorClient, styles] = await Promise.all([
    readFile(new URL("../public/simulator.html", import.meta.url), "utf8"),
    readFile(new URL("../public/simulator.js", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
  ]);
  assert.match(simulatorClient, /previewCache\.set\(cacheKey, result\);\s*result\.catch\(\(\) => previewCache\.delete\(cacheKey\)\);/);
  assert.match(simulator, /id="matchup-blue-picks"[^>]*data-slider[^>]*data-slider-no-dots[^>]*>[\s\S]*data-slider-track/);
  assert.match(simulator, /id="matchup-red-picks"[^>]*data-slider[^>]*data-slider-no-dots[^>]*>[\s\S]*data-slider-track/);
  assert.match(simulatorClient, /querySelector\("\[data-slider-track\]"\)/);
  assert.match(simulatorClient, /className = "matchup-pick"/);
  assert.match(simulatorClient, /data-slider-item/);
  assert.match(styles, /\.matchup-bar\s*\{[^}]*overflow-x:\s*clip/);
  assert.match(styles, /\.matchup-picks\s+\[data-slider-item\]\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/);
  assert.match(styles, /\.matchup-pick\s+img\s*\{[^}]*object-fit:\s*cover/);
});