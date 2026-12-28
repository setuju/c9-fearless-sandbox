import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { test } from "node:test";
import apiFunction from "../api/[...route].mjs";
import { loadDataset } from "../src/data.mjs";
import { refreshCatalog } from "../src/champions.mjs";
import { refreshItems } from "../src/items.mjs";
import { SIMULATOR_PICK_POOL } from "../src/draftEngine.mjs";
import { clearGridHistoryCacheForTests } from "../src/gridHistory.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function assertJsonHeaders(response) {
  assert.equal(response.headers.get("Content-Type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
}

async function callApi(request) {
  const response = await apiFunction.fetch(request);
  assertJsonHeaders(response);
  return response;
}

function apiGet(path) {
  return new Request(`https://example.test${path}`);
}

test("catch-all health endpoint returns an ISO timestamp and enforces GET", async () => {
  const response = await callApi(apiGet("/api/health"));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.status, "ok");
  assert.equal(new Date(payload.timestamp).toISOString(), payload.timestamp);

  const methodResponse = await callApi(post("https://example.test/api/health", {}));
  assert.equal(methodResponse.status, 405);
  assert.deepEqual(await methodResponse.json(), { error: "Method not allowed." });
});

test("catch-all returns 404 for unknown simulator champions on items and score", async () => {
  for (const pathname of ["/api/simulator/items/NotARealChampion", "/api/simulator/score/NotARealChampion"]) {
    const response = await callApi(apiGet(pathname));
    assert.equal(response.status, 404, `GET ${pathname}`);
    assert.deepEqual(await response.json(), { error: "Champion not found." });
  }
});

test("catch-all exposes local GRID status and a clear no-dataset response", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "grid-vercel-status-"));
  const previous = process.env.STL_DATA_DIR;
  process.env.STL_DATA_DIR = join(temporaryDirectory, "missing-grid-data");
  clearGridHistoryCacheForTests();
  try {
    const statusResponse = await callApi(apiGet("/api/grid/status"));
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.equal(status.available, false);
    assert.match(status.note, /not bundled/);

    const gamesResponse = await callApi(apiGet("/api/grid/games"));
    assert.equal(gamesResponse.status, 503);
    assert.match((await gamesResponse.json()).error, /set STL_DATA_DIR/);
  } finally {
    clearGridHistoryCacheForTests();
    if (previous === undefined) delete process.env.STL_DATA_DIR;
    else process.env.STL_DATA_DIR = previous;
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("catch-all enforces methods, JSON parsing and the request body limit", async () => {
  const writePaths = [
    "/api/sessions",
    "/api/forecast",
    "/api/simulator/sessions",
    "/api/simulator/intent",
    "/api/simulator/action",
    "/api/simulator/ai-turn",
    "/api/simulator/gamemaster-turn",
  ];
  for (const pathname of writePaths) {
    const response = await callApi(apiGet(pathname));
    assert.equal(response.status, 405, `GET ${pathname}`);
    assert.deepEqual(await response.json(), { error: "Method not allowed." });
  }

  const readPaths = [
    "/api/games",
    "/api/profile",
    "/api/champions",
    "/api/items",
    "/api/health",
    "/api/team-items",
    "/api/simulator/champions",
    "/api/simulator/items/Ahri",
    "/api/simulator/score/Ahri",
    "/api/grid/status",
    "/api/grid/games",
    "/api/grid/games/11111111-1111-4111-8111-111111111111",
  ];
  for (const pathname of readPaths) {
    const response = await callApi(post(`https://example.test${pathname}`, {}));
    assert.equal(response.status, 405, `POST ${pathname}`);
    assert.deepEqual(await response.json(), { error: "Method not allowed." });
  }

  const malformed = await callApi(new Request("https://example.test/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  }));
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: "Request body must be valid JSON." });

  const oversized = await callApi(new Request("https://example.test/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "x".repeat(32768) }),
  }));
  assert.equal(oversized.status, 413);
  assert.deepEqual(await oversized.json(), { error: "Request body is too large." });
});

test("catch-all rejects extra and malformed dynamic path segments as JSON", async () => {
  for (const pathname of ["/api/champions/Ahri/extra", "/api/simulator/items/Ahri/extra"]) {
    const response = await callApi(apiGet(pathname));
    assert.equal(response.status, 404, pathname);
    assert.doesNotMatch(await response.text(), /Error:| at .*\(/);
  }

  const malformed = await callApi(apiGet("/api/champions/%E0%A4%A"));
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, "Champion name is invalid.");

  const encodedSeparator = await callApi(apiGet("/api/simulator/items/Ahri%2F..%2FAhri"));
  assert.equal(encodedSeparator.status, 404);
});

test("only the catch-all Vercel function remains", () => {
  const apiRoot = fileURLToPath(new URL("../api/", import.meta.url));
  const collectFunctions = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectFunctions(path);
    return entry.isFile() && entry.name.endsWith(".mjs") ? [path] : [];
  });
  const functions = collectFunctions(apiRoot);
  assert.equal(functions.length, 1);
  assert.equal(functions[0], join(apiRoot, "[...route].mjs"));
});

test("Vercel config routes nested APIs and preserves static-page rewrites and headers", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(config.rewrites[0], {
    source: "/api/(.*)",
    destination: "/api/[...route]",
  });
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/" && destination === "/index.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/story" && destination === "/story.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/simulator" && destination === "/simulator.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/scenario" && destination === "/scenario.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/teams" && destination === "/teams.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/replay" && destination === "/replay.html"));
  assert.ok(config.rewrites.some(({ source, destination }) => source === "/history" && destination === "/history.html"));
  const headers = config.headers.flatMap((rule) => rule.headers);
  assert.ok(headers.some(({ key, value }) => key === "X-Content-Type-Options" && value === "nosniff"));
  assert.ok(headers.some(({ key }) => key === "Content-Security-Policy"));
});

test("Vercel functions keep each upcoming action hidden across stateless requests", async () => {
  const gamesResponse = await callApi(new Request("https://example.test/api/games"));
  assert.equal(gamesResponse.status, 200);
  const games = await gamesResponse.json();
  assert.equal(games.gameCount, 2);

  const startResponse = await callApi(post("https://example.test/api/sessions", {
    gameNumber: 1,
  }));
  assert.equal(startResponse.status, 201);
  const start = await startResponse.json();
  assert.equal(start.hiddenTeamId, dataset.profile.teamId);
  const firstAction = dataset.games[0].actions.find((action) => action.slot === start.turn.slot);
  assert.ok(firstAction);
  assert.doesNotMatch(JSON.stringify(start), new RegExp(firstAction.character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const revealResponse = await callApi(post("https://example.test/api/forecast", {
    sessionId: start.sessionId,
    type: firstAction.type,
    character: firstAction.character,
  }));
  assert.equal(revealResponse.status, 200);
  const reveal = await revealResponse.json();
  assert.equal(reveal.lastReveal.actual.character, firstAction.character);
  assert.equal(reveal.lastReveal.score.total, 100);
  assert.equal(reveal.lastReveal.detailed.coverage >= 0 && reveal.lastReveal.detailed.coverage <= 1, true);
  const nextAction = dataset.games[0].actions.find((action) => action.slot === reveal.turn.slot);
  assert.ok(nextAction);
  assert.doesNotMatch(JSON.stringify(reveal), new RegExp(nextAction.character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const nextResponse = await callApi(post("https://example.test/api/forecast", {
    sessionId: reveal.sessionId,
    type: nextAction.type,
    character: nextAction.character,
  }));
  const next = await nextResponse.json();
  assert.equal(next.lastReveal.actual.character, nextAction.character);
  assert.equal(next.score.completed, 2);
});

test("Vercel profile endpoint returns summaries only and excludes the scenario", async () => {
  const response = await callApi(apiGet("/api/profile"));
  assert.equal(response.status, 200);
  const profile = await response.json();
  assert.equal(profile.profile.teamId, "53165");
  assert.equal(profile.summary.seriesCount, 8);
  assert.equal(profile.summary.sampleCount, 80);
  assert.equal("scenario" in profile, false);
  assert.equal("draftActions" in profile, false);
  assert.equal("games" in profile.profile, false);
  assert.equal("seriesId" in profile, false);
  assert.equal(JSON.stringify(profile).includes(dataset.seriesId), false);
});

test("Vercel team endpoint returns the aggregate index without row-level GRID records", async () => {
  const response = await callApi(apiGet("/api/teams"));
  assert.equal(response.status, 200);
  const index = await response.json();
  assert.deepEqual(index.teams.map((team) => team.name), ["Karmine Corp", "Cloud9 Kia"]);
  assert.equal("events" in index, false);
  assert.equal("games" in index, false);
  assert.equal("seriesId" in index, false);
});

test("Vercel champions endpoint returns cached assets and profile-derived counts", async () => {
  const originalFetch = globalThis.fetch;
  const aliases = {
    wukong: "MonkeyKing",
    nunuwillump: "Nunu",
    reksai: "RekSai",
    ksante: "KSante",
    kaisa: "Kaisa",
    chogath: "Chogath",
    kogmaw: "KogMaw",
    velkoz: "VelKoz",
    belveth: "Belveth",
    leesin: "LeeSin",
    drmundo: "DrMundo",
    aureliansol: "AurelionSol",
    jarvaniv: "JarvanIV",
    missfortune: "MissFortune",
    mountaingiant: "Mountaingiant",
    tahmkench: "TahmKench",
    twistedfate: "TwistedFate",
    xinzhao: "XinZhao",
  };
  const names = new Set([
    ...dataset.profile.draftActions.map((action) => action.character),
    ...Object.keys(dataset.championRoles),
    "Ahri",
  ]);
  const data = {};
  for (const name of names) {
    const normalized = name.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
    const id = aliases[normalized] ?? name.replace(/[^a-z0-9]/gi, "");
    data[id] = { id, name };
  }
  data.Kaisa = { id: "Kaisa", name: "Kai'Sa" };
  data.Nunu = { id: "Nunu", name: "Nunu & Willump" };
  data.AurelionSol = { id: "AurelionSol", name: "Aurelion Sol" };
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/api/versions.json")) {
      return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
    }
    return new Response(JSON.stringify({ data }), { status: 200 });
  };

  try {
    await refreshCatalog();
    const response = await callApi(apiGet("/api/champions"));
    assert.equal(response.status, 200);
    const payload = await response.json();
    const action = dataset.profile.draftActions[0];
    const entry = Object.values(payload.champions).find((champion) => champion.displayName === action.character);
    assert.ok(entry);
    assert.equal(typeof entry.profilePickCount, "number");
    assert.equal(typeof entry.profileBanCount, "number");
    assert.equal(entry.profilePickCount, dataset.profile.draftActions.filter((item) => item.character === action.character && item.type === "pick").length);
    assert.equal(entry.profileBanCount, dataset.profile.draftActions.filter((item) => item.character === action.character && item.type === "ban").length);
    assert.equal("scenario" in payload, false);
    assert.equal("draftActions" in payload, false);

    const detailResponse = await callApi(apiGet("/api/champions/Ahri"));
    assert.equal(detailResponse.status, 200);
    const detail = await detailResponse.json();
    assert.equal(detail.champions.Ahri.displayName, "Ahri");
    assert.equal(typeof detail.champions.Ahri.profile.firstPickRate, "number");
    assert.equal("games" in detail, false);
    assert.equal("scenario" in detail, false);
    assert.equal("seriesId" in detail, false);

    for (const name of ["Kai%27Sa", "Nunu%20%26%20Willump", "Aurelion%20Sol"]) {
      const encodedDetail = await callApi(apiGet(`/api/champions/${name}`));
      assert.equal(encodedDetail.status, 200, name);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Vercel simulator routes build a freeform draft and reject an already-banned champion", async () => {
  const originalFetch = globalThis.fetch;
  const aliases = { wukong: "MonkeyKing", ksante: "KSante", kaisa: "Kaisa", drmundo: "DrMundo", leesin: "LeeSin", xinzhao: "XinZhao" };
  const champions = {};
  for (const name of Object.keys(dataset.championRoles)) {
    const normalized = name.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
    const id = aliases[normalized] ?? name.replace(/[^a-z0-9]/gi, "");
    champions[id] = { id, name };
  }
  const itemSource = {
    "6655": { name: "Luden's Companion", maps: { "11": true }, gold: { total: 2850, base: 900, purchasable: true }, tags: ["Legendary", "MagicPenetration", "AbilityHaste", "Mana", "SpellDamage"], stats: { FlatMagicDamageMod: 80 }, description: "" },
    "3033": { name: "Mortal Reminder", maps: { "11": true }, gold: { total: 3000, base: 700, purchasable: true }, tags: ["Legendary", "ArmorPenetration", "PhysicalDamage"], stats: { FlatPhysicalDamageMod: 35, PercentArmorPenetration: 0.3 }, description: "Grievous Wounds" },
    "3001": { name: "Abyssal Mask", maps: { "11": true }, gold: { total: 2400, base: 800, purchasable: true }, tags: ["Legendary", "Health", "SpellBlock"], stats: { FlatHPPoolMod: 350, FlatSpellBlock: 50 }, description: "" },
    "3107": { name: "Redemption", maps: { "11": true }, gold: { total: 2300, base: 700, purchasable: true }, tags: ["Legendary", "Support", "Aura", "Health", "AbilityHaste"], stats: { FlatHPPoolMod: 200 }, description: "" },
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/versions.json")) return new Response(JSON.stringify(["16.23.1"]));
    if (url.endsWith("/data/en_US/champion.json")) return new Response(JSON.stringify({ data: champions }));
    if (url.endsWith("/data/en_US/item.json")) return new Response(JSON.stringify({ data: itemSource }));
    if (url.endsWith("/data/en_US/championFull.json")) return new Response(JSON.stringify({ data: {} }));
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  try {
    await refreshCatalog();
    await refreshItems();
    const championResponse = await callApi(apiGet("/api/simulator/champions"));
    assert.equal(championResponse.status, 200);
    const championPayload = await championResponse.json();
    assert.equal(Object.keys(championPayload.champions).length, SIMULATOR_PICK_POOL.length);
    assert.ok(championPayload.champions.Ahri.squareIconUrl.includes("/img/champion/Ahri.png"));

    const startResponse = await callApi(post("https://example.test/api/simulator/sessions", {
      userSide: "blue",
      coachIntent: { playstyle: "early" },
    }));
    assert.equal(startResponse.status, 201);
    let session = await startResponse.json();
    assert.equal(session.cursor, 0);
    assert.equal(session.turn.action, "ban");
    assert.equal(session.turn.side, "blue");
    assert.deepEqual(session.coachIntent, {
      preferredEscort: "Auto",
      priorityLane: "Auto",
      playstyle: "early",
    });
    const emptyPreviewResponse = await callApi(post("https://example.test/api/simulator/preview", {
      sessionId: session.sessionId,
    }));
    assert.equal(emptyPreviewResponse.status, 200);
    const emptyPreview = await emptyPreviewResponse.json();
    assert.equal(emptyPreview.actionsRecorded, 0);
    assert.equal(emptyPreview.liveProjection.draftWinPct, 50);
    assert.equal(Number.isFinite(emptyPreview.intentPreview.score), true);

    const banResponse = await callApi(post("https://example.test/api/simulator/action", {
      sessionId: session.sessionId,
      actionType: "ban",
      championName: "Ahri",
    }));
    assert.equal(banResponse.status, 200);
    session = await banResponse.json();
    assert.equal(session.cursor, 2);
    assert.equal(session.blueBans[0].champion, "Ahri");
    assert.equal(session.redBans.length, 1);
    const partialPreviewResponse = await callApi(post("https://example.test/api/simulator/preview", {
      sessionId: session.sessionId,
    }));
    assert.equal(partialPreviewResponse.status, 200);
    assert.equal((await partialPreviewResponse.json()).actionsRecorded, 2);

    const intentResponse = await callApi(post("https://example.test/api/simulator/intent", {
      sessionId: session.sessionId,
      coachIntent: { preferredEscort: "MidFirst" },
    }));
    assert.equal(intentResponse.status, 200);
    session = await intentResponse.json();
    assert.deepEqual(session.coachIntent, {
      preferredEscort: "MidFirst",
      priorityLane: "Auto",
      playstyle: "early",
    });

    const duplicateBan = await callApi(post("https://example.test/api/simulator/action", {
      sessionId: session.sessionId,
      actionType: "ban",
      championName: "Ahri",
    }));
    assert.equal(duplicateBan.status, 400);
    assert.match((await duplicateBan.json()).error, /unavailable/);

    const itemResponse = await callApi(apiGet("/api/simulator/items/Ahri?role=MID"));
    assert.equal(itemResponse.status, 200);
    assert.ok((await itemResponse.json()).coreItems.length > 0);
    const normalizedRoleResponse = await callApi(apiGet("/api/simulator/items/Ahri?role=%20mid%20"));
    assert.equal(normalizedRoleResponse.status, 200);
    assert.equal((await normalizedRoleResponse.json()).role, "MID");
    const invalidRoleResponse = await callApi(apiGet("/api/simulator/items/Ahri?role=INVALID"));
    assert.equal(invalidRoleResponse.status, 400);
    assert.deepEqual(await invalidRoleResponse.json(), { error: "Choose a valid role." });

    const scoreResponse = await callApi(apiGet("/api/simulator/score/Sylas?role=TOP&laneOpponent=Malphite"));
    assert.equal(scoreResponse.status, 200);
    assert.ok((await scoreResponse.json()).components.laneCounter >= 0.8);

    const itemsResponse = await callApi(apiGet("/api/items"));
    assert.equal(itemsResponse.status, 200);
    assert.ok(Object.keys((await itemsResponse.json()).items).length > 0);
    const teamWithoutSession = await callApi(apiGet("/api/team-items"));
    assert.equal(teamWithoutSession.status, 400);

    const historySessionResponse = await callApi(post("https://example.test/api/sessions", { gameNumber: 1 }));
    const historySession = await historySessionResponse.json();
    const teamItemsResponse = await callApi(apiGet(`/api/team-items?sessionId=${encodeURIComponent(historySession.sessionId)}`));
    assert.equal(teamItemsResponse.status, 200);
    assert.equal((await teamItemsResponse.json()).coach.roles.length, 5);

    const gameMasterTurnResponse = await callApi(post("https://example.test/api/simulator/gamemaster-turn", { sessionId: session.sessionId }));
    assert.equal(gameMasterTurnResponse.status, 200);
    const gameMasterTurn = await gameMasterTurnResponse.json();
    assert.equal(gameMasterTurn.cursor, session.cursor);
    assert.equal(gameMasterTurn.modeLabel, "GameMaster");
    assert.equal("aiSide" in gameMasterTurn, false);

    const legacyTurnResponse = await callApi(post("https://example.test/api/simulator/ai-turn", { sessionId: session.sessionId }));
    assert.equal(legacyTurnResponse.status, 200);
    assert.equal((await legacyTurnResponse.json()).cursor, session.cursor);

    const redStartResponse = await callApi(post("https://example.test/api/simulator/sessions", { userSide: "red" }));
    const redStart = await redStartResponse.json();
    assert.equal(redStart.actions[0].side, "blue");
    assert.equal(redStart.actions[0].type, "ban");

    const manualStartResponse = await callApi(post("https://example.test/api/simulator/sessions", {
      userSide: "blue",
      mode: "manual",
    }));
    assert.equal(manualStartResponse.status, 201);
    let manual = await manualStartResponse.json();
    assert.equal(manual.mode, "manual");
    assert.equal(manual.modeLabel, "Manual Draftpick");
    assert.equal(manual.turn.isUserTurn, true);
    assert.equal(manual.gameMasterSide, null);
    assert.equal(manual.actions.length, 0);

    const outOfTurn = await callApi(post("https://example.test/api/simulator/action", {
      sessionId: manual.sessionId,
      actionType: "ban",
      championName: "Ahri",
      side: "red",
    }));
    assert.equal(outOfTurn.status, 400);
    assert.match((await outOfTurn.json()).error, /out of turn/i);

    while (!manual.finished) {
      const step = manual.turn;
      const unavailable = new Set(manual.actions.map((action) => action.champion));
      const championName = Object.keys(championPayload.champions).find((name) => !unavailable.has(name));
      assert.ok(championName);
      const previousLength = manual.actions.length;
      const manualActionResponse = await callApi(post("https://example.test/api/simulator/action", {
        sessionId: manual.sessionId,
        actionType: step.action,
        championName,
        side: step.side,
        ...(step.role ? { role: step.role } : {}),
      }));
      assert.equal(manualActionResponse.status, 200);
      manual = await manualActionResponse.json();
      assert.equal(manual.actions.length, previousLength + 1);
      assert.equal(manual.actions.at(-1).step, previousLength);
      assert.equal(manual.actions.at(-1).side, step.side);
    }
    assert.equal(manual.actions.length, 20);
    assert.equal(manual.postDraftAnalysis.finished, true);
    for (const field of ["draftWinPct", "fullItemWinPct", "gankingWinPct"]) {
      assert.ok(manual.postDraftAnalysis[field] >= 0 && manual.postDraftAnalysis[field] <= 100);
    }
    assert.ok(manual.postDraftAnalysis.coachesCorner.gameplayEscort.rationale);
    assert.ok(manual.postDraftAnalysis.coachesCorner.minionMonsterGuide.monsters.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});