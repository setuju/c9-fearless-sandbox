import assert from "node:assert/strict";
import { test } from "node:test";
import gamesFunction from "../api/games.mjs";
import sessionsFunction from "../api/sessions.mjs";
import forecastFunction from "../api/forecast.mjs";
import profileFunction from "../api/profile.mjs";
import championsFunction from "../api/champions.mjs";
import championDetailFunction from "../api/champions/[name].mjs";
import simulatorChampionsFunction from "../api/simulator/champions.mjs";
import simulatorSessionsFunction from "../api/simulator/sessions.mjs";
import simulatorActionFunction from "../api/simulator/action.mjs";
import simulatorItemFunction from "../api/simulator/items/[championName].mjs";
import simulatorScoreFunction from "../api/simulator/score/[championName].mjs";
import { loadDataset } from "../src/data.mjs";
import { refreshCatalog } from "../src/champions.mjs";
import { refreshItems } from "../src/items.mjs";
import { SIMULATOR_PICK_POOL } from "../src/draftEngine.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("Vercel functions keep each upcoming action hidden across stateless requests", async () => {
  const gamesResponse = await gamesFunction.fetch(new Request("https://example.test/api/games"));
  assert.equal(gamesResponse.status, 200);
  const games = await gamesResponse.json();
  assert.equal(games.gameCount, 2);

  const startResponse = await sessionsFunction.fetch(post("https://example.test/api/sessions", {
    gameNumber: 1,
  }));
  assert.equal(startResponse.status, 201);
  const start = await startResponse.json();
  assert.equal(start.hiddenTeamId, dataset.profile.teamId);
  const firstAction = dataset.games[0].actions.find((action) => action.slot === start.turn.slot);
  assert.ok(firstAction);
  assert.doesNotMatch(JSON.stringify(start), new RegExp(firstAction.character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const revealResponse = await forecastFunction.fetch(post("https://example.test/api/forecast", {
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

  const nextResponse = await forecastFunction.fetch(post("https://example.test/api/forecast", {
    sessionId: reveal.sessionId,
    type: nextAction.type,
    character: nextAction.character,
  }));
  const next = await nextResponse.json();
  assert.equal(next.lastReveal.actual.character, nextAction.character);
  assert.equal(next.score.completed, 2);
});

test("Vercel profile endpoint returns summaries only and excludes the scenario", async () => {
  const response = await profileFunction.fetch(new Request("https://example.test/api/profile"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const profile = await response.json();
  assert.equal(profile.profile.teamId, "53165");
  assert.equal(profile.summary.seriesCount, 8);
  assert.equal(profile.summary.sampleCount, 80);
  assert.equal("scenario" in profile, false);
  assert.equal("draftActions" in profile, false);
  assert.equal("games" in profile.profile, false);
  assert.equal(JSON.stringify(profile).includes(dataset.seriesId), false);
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
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/api/versions.json")) {
      return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
    }
    return new Response(JSON.stringify({ data }), { status: 200 });
  };

  try {
    await refreshCatalog();
    const response = await championsFunction.fetch(new Request("https://example.test/api/champions"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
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

    const detailResponse = await championDetailFunction.fetch(new Request("https://example.test/api/champions/Ahri"));
    assert.equal(detailResponse.status, 200);
    const detail = await detailResponse.json();
    assert.equal(detail.champions.Ahri.displayName, "Ahri");
    assert.equal(typeof detail.champions.Ahri.profile.firstPickRate, "number");
    assert.equal("games" in detail, false);
    assert.equal("scenario" in detail, false);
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
    const championResponse = await simulatorChampionsFunction.fetch(new Request("https://example.test/api/simulator/champions"));
    assert.equal(championResponse.status, 200);
    const championPayload = await championResponse.json();
    assert.equal(Object.keys(championPayload.champions).length, SIMULATOR_PICK_POOL.length);
    assert.ok(championPayload.champions.Ahri.squareIconUrl.includes("/img/champion/Ahri.png"));

    const startResponse = await simulatorSessionsFunction.fetch(post("https://example.test/api/simulator/sessions", { userSide: "blue" }));
    assert.equal(startResponse.status, 201);
    let session = await startResponse.json();
    assert.equal(session.cursor, 0);
    assert.equal(session.turn.action, "ban");
    assert.equal(session.turn.side, "blue");

    const banResponse = await simulatorActionFunction.fetch(post("https://example.test/api/simulator/action", {
      sessionId: session.sessionId,
      actionType: "ban",
      championName: "Ahri",
    }));
    assert.equal(banResponse.status, 200);
    session = await banResponse.json();
    assert.equal(session.cursor, 2);
    assert.equal(session.blueBans[0].champion, "Ahri");
    assert.equal(session.redBans.length, 1);

    const duplicateBan = await simulatorActionFunction.fetch(post("https://example.test/api/simulator/action", {
      sessionId: session.sessionId,
      actionType: "ban",
      championName: "Ahri",
    }));
    assert.equal(duplicateBan.status, 400);
    assert.match((await duplicateBan.json()).error, /unavailable/);

    const itemResponse = await simulatorItemFunction.fetch(new Request("https://example.test/api/simulator/items/Ahri?role=MID"));
    assert.equal(itemResponse.status, 200);
    assert.ok((await itemResponse.json()).coreItems.length > 0);
    const scoreResponse = await simulatorScoreFunction.fetch(new Request("https://example.test/api/simulator/score/Sylas?role=TOP&laneOpponent=Malphite"));
    assert.equal(scoreResponse.status, 200);
    assert.ok((await scoreResponse.json()).components.laneCounter >= 0.8);

    const redStartResponse = await simulatorSessionsFunction.fetch(post("https://example.test/api/simulator/sessions", { userSide: "red" }));
    const redStart = await redStartResponse.json();
    assert.equal(redStart.actions[0].side, "blue");
    assert.equal(redStart.actions[0].type, "ban");
  } finally {
    globalThis.fetch = originalFetch;
  }
});