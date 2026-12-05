import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  assert.match(simulator, /role="grid" aria-label="Available champions"/);
  assert.match(simulator, /role="dialog" aria-modal="true" aria-labelledby="item-detail-title"/);
  assert.match(history, /src="\/history\.js"/);
  assert.match(history, /href="\/" class="nav-link">Draft Simulator/);
  assert.match(historyClient, /\/api\/forecast/);
  assert.match(simulatorClient, /\/api\/simulator\/sessions/);
  assert.match(simulatorClient, /\/api\/simulator\/score/);
  assert.match(simulatorClient, /ArrowUp/);
  assert.match(simulatorClient, /navigator\.clipboard\.writeText/);
  assert.match(server, /\["\/", \["simulator\.html"/);
  assert.match(server, /\["\/history", \["history\.html"/);
  assert.match(vercel, /"destination": "\/simulator\.html"/);
  assert.match(vercel, /"destination": "\/history\.html"/);
});