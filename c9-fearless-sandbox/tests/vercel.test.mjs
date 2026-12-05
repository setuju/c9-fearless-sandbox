import assert from "node:assert/strict";
import { test } from "node:test";
import gamesFunction from "../api/games.mjs";
import sessionsFunction from "../api/sessions.mjs";
import forecastFunction from "../api/forecast.mjs";
import profileFunction from "../api/profile.mjs";
import championsFunction from "../api/champions.mjs";
import championDetailFunction from "../api/champions/[name].mjs";
import { loadDataset } from "../src/data.mjs";
import { refreshCatalog } from "../src/champions.mjs";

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