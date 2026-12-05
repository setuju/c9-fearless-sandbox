import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadDataset } from "../src/data.mjs";
import { buildChampionCatalog, getChampionAsset, refreshCatalog } from "../src/champions.mjs";
import { createSandboxServer } from "../src/server.mjs";

const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));

function normalizedName(name) {
  return String(name).toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function makeChampionData(names) {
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
  const entries = {};
  for (const name of names) {
    const key = aliases[normalizedName(name)] ?? name.replace(/[^a-z0-9]/gi, "");
    entries[key] = { id: key, name };
  }
  return entries;
}

test("Data Dragon assets cache, resolve aliases, and merge profile-only counts", async () => {
  const originalFetch = globalThis.fetch;
  const originalVersion = "16.23.1";
  let version = originalVersion;
  const requestedUrls = [];
  const championNames = [
    ...dataset.profile.draftActions.map((action) => action.character),
    ...Object.keys(dataset.championRoles),
    "Ahri",
    "Wukong",
    "K'Sante",
  ];
  const championData = makeChampionData(championNames);
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith("/api/versions.json")) {
      return new Response(JSON.stringify([version]), { status: 200 });
    }
    if (url.endsWith("/data/en_US/champion.json")) {
      return new Response(JSON.stringify({ data: championData }), { status: 200 });
    }
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  let server;
  try {
    const catalog = await refreshCatalog();
    assert.equal(catalog.version, originalVersion);
    const [ahri, wukong, ksante, unknown] = await Promise.all([
      getChampionAsset("Ahri"),
      getChampionAsset("Wukong"),
      getChampionAsset("K'Sante"),
      getChampionAsset("Unknown Champion"),
    ]);
    assert.equal(requestedUrls.length, 2);
    assert.equal(ahri.ddragonKey, "Ahri");
    assert.equal(ahri.displayName, "Ahri");
    assert.ok(ahri.squareIconUrl.endsWith("/16.23.1/img/champion/Ahri.png"));
    assert.ok(ahri.loadingUrl.includes("/img/champion/loading/Ahri_0.jpg"));
    assert.ok(ahri.splashUrl.includes("/img/champion/splash/Ahri_0.jpg"));
    assert.equal(wukong.ddragonKey, "MonkeyKing");
    assert.equal(ksante.ddragonKey, "KSante");
    assert.equal(unknown, null);

    const synthetic = await buildChampionCatalog({
      draftActions: [
        { seriesId: "profile-1", type: "pick", character: "Ahri" },
        { seriesId: "profile-2", type: "pick", character: "Ahri" },
        { seriesId: "profile-1", type: "ban", character: "Ahri" },
      ],
    }, dataset.championRoles);
    assert.equal(synthetic.champions.Ahri.profilePickCount, 2);
    assert.equal(synthetic.champions.Ahri.profileBanCount, 1);
    assert.equal(synthetic.champions.Ahri.profileSeriesCount, 2);
    assert.equal(synthetic.champions.Ahri.profilePickSeriesCount, 2);
    assert.equal(synthetic.champions.Ahri.profileBanSeriesCount, 1);

    server = createSandboxServer(dataset);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const response = await originalFetch(`http://127.0.0.1:${server.address().port}/api/champions`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Security-Policy"), /img-src[^;]*ddragon\.leagueoflegends\.com/);
    const payload = await response.json();
    assert.equal(payload.version, originalVersion);
    assert.ok(payload.champions.Ahri.squareIconUrl);
    assert.deepEqual(payload.champions.Ahri.roles, ["MID"]);
    assert.deepEqual(payload.champions.Ahri.archetypes, ["ASSASSIN", "MOBILE_MAGE"]);
    assert.deepEqual(payload.champions.MonkeyKing.roles, ["JUNGLE"]);
    const ahriActions = dataset.profile.draftActions.filter((action) => action.character === "Ahri");
    assert.equal(payload.champions.Ahri.profilePickCount, ahriActions.filter((action) => action.type === "pick").length);
    assert.equal(payload.champions.Ahri.profileBanCount, ahriActions.filter((action) => action.type === "ban").length);
    assert.equal("scenario" in payload, false);
    assert.equal(JSON.stringify(payload).includes(dataset.seriesId), false);

    version = "16.23.2";
    const refreshed = await refreshCatalog();
    assert.equal(refreshed.version, version);
    assert.equal(requestedUrls.length, 4);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
  }
});

test("champion profile chips and detail drawer remain accessible and icon-based", async () => {
  const [app, html, css, vercel] = await Promise.all([
    readFile(new URL("../public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  ]);
  assert.match(app, /function renderChampionIcon\(/);
  assert.match(app, /function openChampionDetails\(/);
  assert.match(app, /event\.key === "Escape"/);
  assert.match(app, /if \(event\.target === elements\.championDrawer\)/);
  assert.match(html, /<details class="profile-series-details">/);
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="champion-detail-title"/);
  assert.match(css, /\.champion-chip-icon \{ width: 48px; height: 48px;/);
  assert.match(css, /\.action-champion-icon \{[^}]*width: 32px; height: 32px;/);
  assert.match(vercel, /img-src[^\"]*ddragon\.leagueoflegends\.com/);
});