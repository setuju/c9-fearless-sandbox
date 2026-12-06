import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";

test("simulator and GRID history are separate navigable pages with accessible simulator controls", async () => {
  const [simulator, history, simulatorClient, historyClient, server, vercel] = await Promise.all([
    readFile(new URL("../public/simulator.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
    readFile(new URL("../public/simulator.js", import.meta.url), "utf8"),
    readFile(new URL("../public/history.js", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  ]);

  assert.match(simulator, /href="\/" class="nav-link" aria-current="page">Draft Simulator/);
  assert.match(simulator, /href="\/history" class="nav-link">GRID History/);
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
  assert.match(simulator, /id="post-draft-analysis"[^>]*hidden/);
  assert.match(simulator, /id="analysis-draft-source"/);
  assert.match(simulator, /id="analysis-items-source"/);
  assert.match(simulator, /id="analysis-gank-source"/);
  assert.match(simulator, /Support gameplay escort/);
  assert.match(simulatorClient, /projectionSources\?\.draftWinPct\?\.source/);
  assert.match(simulatorClient, /Heuristic draft-only fallback/);
  assert.match(simulatorClient, /mode: selectedMode/);
  assert.match(simulatorClient, /GameMaster is evaluating available options/);
  assert.match(simulatorClient, /\/api\/simulator\/intent/);
  assert.match(simulatorClient, /\/api\/simulator\/preview/);
  assert.match(simulatorClient, /function renderLiveProjection/);
  assert.match(simulatorClient, /alignment\?\.conflicts/);
  assert.doesNotMatch(simulatorClient, /The AI is scoring|Opponent is thinking/);
  assert.match(simulator, /role="grid" aria-label="Available champions"/);
  assert.match(simulator, /role="dialog" aria-modal="true" aria-labelledby="item-detail-title"/);
  assert.match(history, /src="\/history\.js"/);
  assert.match(history, /id="what-if-content"/);
  assert.match(history, /id="escort-content"/);
  assert.match(history, /href="\/" class="nav-link">Draft Simulator/);
  assert.match(history, /id="grid-replay-title">Historical game reconstruction/);
  assert.match(history, /id="grid-include-invalid"/);
  assert.match(history, /id="grid-event-timeline"/);
  assert.match(history, /id="mistake-analysis"[^>]*hidden/);
  assert.match(historyClient, /function renderMistakeAnalysis\(data\)/);
  assert.match(historyClient, /function renderWinCauses\(data\)/);
  assert.match(historyClient, /function renderWhatIf\(results\)/);
  assert.match(historyClient, /renderWhatIf\(data\.whatIf \?\? \[\]\)/);
  assert.match(historyClient, /renderMistakeAnalysis\(lastGridAnalysis\)/);
  assert.match(historyClient, /window\.C9HistoryAnalysis/);
  assert.match(historyClient, /\/api\/forecast/);
  assert.match(historyClient, /\/api\/grid\/status/);
  assert.match(historyClient, /\/api\/grid\/games\//);
  assert.match(historyClient, /gridGames\.map\(\(game\) => \{[\s\S]*return option;/);
  assert.match(simulatorClient, /\/api\/simulator\/sessions/);
  assert.match(simulatorClient, /\/api\/simulator\/score/);
  assert.match(simulatorClient, /ArrowUp/);
  assert.match(simulatorClient, /navigator\.clipboard\.writeText/);
  assert.match(server, /\["\/", \["simulator\.html"/);
  assert.match(server, /\["\/history", \["history\.html"/);
  assert.match(vercel, /"destination": "\/simulator\.html"/);
  assert.match(vercel, /"destination": "\/history\.html"/);
});

test("user-facing draft partner strings use GameMaster instead of AI", async () => {
  const publicDir = new URL("../public/", import.meta.url);
  const publicFiles = (await readdir(publicDir)).filter((file) => /\.(?:html|js)$/.test(file));
  const sourceFiles = [
    ...publicFiles.map((file) => join(publicDir.pathname, file)),
    new URL("../src/api.mjs", import.meta.url),
    new URL("../src/vercel-function.mjs", import.meta.url),
  ];
  const sources = await Promise.all(sourceFiles.map((path) => readFile(path, "utf8")));
  const staleLabels = sources.flatMap((source) => source.match(/["'][^"']*\bAI\b[^"']*["']/g) ?? []);
  assert.deepEqual(staleLabels, []);
});