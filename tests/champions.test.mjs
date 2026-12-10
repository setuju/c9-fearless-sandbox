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
        { seriesId: "profile-2", type: "pick", character: "Poppy" },
      ],
    }, dataset.championRoles);
    assert.equal(synthetic.champions.Ahri.profilePickCount, 2);
    assert.equal(synthetic.champions.Ahri.profileBanCount, 1);
    assert.equal(synthetic.champions.Ahri.profileSeriesCount, 2);
    assert.equal(synthetic.champions.Ahri.profilePickSeriesCount, 2);
    assert.equal(synthetic.champions.Ahri.profileBanSeriesCount, 1);
    assert.deepEqual(synthetic.champions.Poppy.profile.roleDistribution, { JUNGLE: 0.5, TOP: 0.5 });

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
    readFile(new URL("../public/history.js", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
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

test("champion detail route caches Data Dragon details and derives profile-only context", async () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const names = ["Ahri", "Nautilus", "Rell", "Sylas"];
  const championData = makeChampionData(names);
  const warnings = [];
  let detailRequests = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/versions.json")) {
      return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
    }
    if (url.endsWith("/data/en_US/champion.json")) {
      return new Response(JSON.stringify({ data: championData }), { status: 200 });
    }
    if (url.endsWith("/champion/Ahri.json")) {
      detailRequests += 1;
      return new Response(JSON.stringify({ data: { Ahri: {
        id: "Ahri",
        name: "Ahri",
        title: "the Nine-Tailed Fox",
        tags: ["Mage", "Assassin"],
        stats: { hp: 570, mp: 418, attackdamage: 53, armor: 21, spellblock: 30, movespeed: 330, difficulty: 3 },
        passive: { name: "Essence Theft", description: "Restore health.", image: { full: "Ahri_P.png" } },
        spells: ["Orb", "Fox-Fire", "Charm", "Spirit Rush"].map((name, index) => ({
          name,
          description: `${name} description`,
          cooldown: "7/7/7/7/7",
          cost: "55",
          image: { full: `${index}.png` },
        })),
        allytips: ["Use the charm."],
        enemytips: ["Watch for the charm."],
      } } }), { status: 200 });
    }
    throw new Error(`Unexpected Data Dragon request: ${url}`);
  };

  const profile = {
    teamId: "kc",
    draftActions: [
      { seriesId: "p1", gameNumber: 1, slot: 1, type: "pick", character: "Ahri" },
      { seriesId: "p1", gameNumber: 1, slot: 2, type: "pick", character: "Nautilus" },
      { seriesId: "p1", gameNumber: 1, slot: 3, type: "pick", character: "Rell" },
      { seriesId: "p1", gameNumber: 1, slot: 4, type: "ban", character: "Sylas" },
      { seriesId: "p2", gameNumber: 1, slot: 1, type: "pick", character: "Ahri" },
      { seriesId: "p2", gameNumber: 1, slot: 2, type: "pick", character: "Nautilus" },
      { seriesId: "p2", gameNumber: 1, slot: 3, type: "pick", character: "Rell" },
    ],
    games: [
      { seriesId: "p1", gameNumber: 1, teams: ["kc", "opp"], winnerTeamId: "kc", patch: "15.1", picks: [
        { teamId: "kc", side: "blue", character: "Ahri", slot: 1 },
        { teamId: "kc", side: "blue", character: "Nautilus", slot: 2 },
        { teamId: "kc", side: "blue", character: "Rell", slot: 3 },
        { teamId: "opp", side: "red", character: "Sylas", slot: 4 },
        { teamId: "opp", side: "red", character: "Uncatalogued Hero", slot: 5 },
      ] },
      { seriesId: "p2", gameNumber: 1, teams: ["kc", "opp"], winnerTeamId: "opp", patch: "15.2", picks: [
        { teamId: "kc", side: "blue", character: "Ahri", slot: 1 },
        { teamId: "kc", side: "blue", character: "Nautilus", slot: 2 },
        { teamId: "kc", side: "blue", character: "Rell", slot: 3 },
        { teamId: "opp", side: "red", character: "Sylas", slot: 4 },
      ] },
    ],
  };
  const testDataset = {
    ...dataset,
    profile,
    championRoles: {
      ...dataset.championRoles,
      Ahri: { roles: ["MID"], archetypes: ["ASSASSIN", "MOBILE_MAGE"] },
      Nautilus: { roles: ["SUPPORT"], archetypes: ["ENGAGE", "TANK"] },
      Sylas: { roles: ["MID"], archetypes: ["DIVER"] },
    },
  };

  let server;
  try {
    console.warn = (...args) => warnings.push(args.join(" "));
    await refreshCatalog();
    server = createSandboxServer(testDataset);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const first = await originalFetch(`${base}/api/champions/Ahri`);
    assert.equal(first.status, 200);
    const payload = await first.json();
    const champion = payload.champions.Ahri;
    assert.equal(champion.stats.hp, 570);
    assert.equal(champion.passive.name, "Essence Theft");
    assert.equal(champion.abilities.length, 4);
    assert.equal(champion.abilities[0].key, "Q");
    assert.deepEqual(champion.allyTips, ["Use the charm."]);
    assert.equal(champion.profile.firstPickRate, 1);
    assert.deepEqual(champion.profile.patchDistribution, { "15.1": 1, "15.2": 1 });
    assert.deepEqual(champion.profile.roleDistribution, { MID: 2 });
    assert.deepEqual(champion.profile.topSynergyPartners[0], {
      champion: "Nautilus",
      wins: 1,
      sampleSize: 2,
      togetherCount: 2,
      winRate: 0.5,
    });
    assert.deepEqual(champion.profile.topSynergyPartners.map((pair) => pair.champion), ["Nautilus", "Rell"]);
    assert.deepEqual(champion.profile.topCounterPicks[0], {
      champion: "Sylas",
      wins: 1,
      sampleSize: 2,
      againstCount: 1,
      meetingCount: 2,
      winRate: 0.5,
    });
    assert.deepEqual(warnings, ["Data Dragon champion not found in profile fixture: Uncatalogued Hero"]);

    const second = await originalFetch(`${base}/api/champions/Ahri`);
    assert.equal(second.status, 200);
    assert.equal(detailRequests, 1);
    const unknown = await originalFetch(`${base}/api/champions/NotAChampion`);
    assert.equal(unknown.status, 404);
    const summary = await originalFetch(`${base}/api/champions`);
    const summaryPayload = await summary.json();
    assert.equal("games" in summaryPayload, false);
    assert.equal("scenario" in summaryPayload, false);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});

test("detail drawer, searchable picker, and draft-state panel have accessible hooks", async () => {
  const [app, html, css] = await Promise.all([
    readFile(new URL("../public/history.js", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
  ]);
  assert.match(app, /function renderChampionPicker\(/);
  assert.match(app, /function renderDraftState\(/);
  assert.match(app, /Repeatedly picked in these profile samples\./);
  assert.doesNotMatch(app, /Comfort pick for this opponent/);
  assert.match(html, /id="champion-picker"/);
  assert.match(html, /id="draft-state"/);
  assert.match(html, /id="champion-detail-abilities"/);
  assert.match(css, /\.champion-picker-grid/);
  assert.match(css, /\.draft-state-card/);
});