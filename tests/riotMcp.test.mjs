import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { RIOT_MCP_TOOLS, RIOT_RATE_LIMITS, createRiotMcp } from "../src/riot-mcp.mjs";

const KEY = "RGAPI-test-key-0123456789abcdef";
const PUUID = "Ab3_".repeat(19) + "Zz9";
const MATCH_ID = "KR_1234567";
const HOUR = 3600000;
const PLATFORMS = ["br1", "eun1", "euw1", "jp1", "kr", "la1", "la2", "na1", "oc1", "tr1", "ru", "ph2", "sg2", "th2", "tw2", "vn2"];
const QUEUES = ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"];

const makeClock = (start = 0) => {
  let time = start;
  return {
    now: () => time,
    set: (value) => {
      time = value;
    },
    advance: (ms) => {
      time += ms;
    },
  };
};

const jsonResponse = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const fakeFetch = (responder = () => jsonResponse(200, { ok: true })) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return responder(url, options);
  };
  return { calls, fetchImpl };
};

const puuidFor = (index) => `${String(index).padStart(4, "0")}${"x".repeat(60)}`;

const rpc = (mcp, method, params, id = 1) => mcp.handleMessage({ jsonrpc: "2.0", id, method, params });
const callTool = (mcp, name, args, id = 1) => rpc(mcp, "tools/call", { name, arguments: args }, id);
const toolPayload = (response) => JSON.parse(response.result.content[0].text);

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const closeServer = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });
const withServer = async (mcp, run) => {
  const server = http.createServer((req, res) => mcp.handleHttp(req, res));
  const port = await listen(server);
  try {
    return await run(port);
  } finally {
    await closeServer(server);
  }
};
const send = (port, { method = "POST", body } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: "/",
        method,
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
    req.end(body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));
  });

const ROUTES = [
  {
    name: "riot_account_by_riot_id",
    args: { region: "americas", gameName: "Hide on bush", tagLine: "KR1" },
    url: "https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Hide%20on%20bush/KR1",
  },
  {
    name: "riot_account_by_puuid",
    args: { region: "europe", puuid: PUUID },
    url: `https://europe.api.riotgames.com/riot/account/v1/accounts/by-puuid/${PUUID}`,
  },
  {
    name: "riot_summoner_by_puuid",
    args: { platform: "kr", puuid: PUUID },
    url: `https://kr.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${PUUID}`,
  },
  {
    name: "riot_match_ids_by_puuid",
    args: { region: "sea", puuid: PUUID, start: 10, count: 5, queue: 420, type: "ranked" },
    url: `https://sea.api.riotgames.com/lol/match/v5/matches/by-puuid/${PUUID}/ids?start=10&count=5&queue=420&type=ranked`,
  },
  {
    name: "riot_match_ids_by_puuid",
    args: { region: "asia", puuid: PUUID },
    url: `https://asia.api.riotgames.com/lol/match/v5/matches/by-puuid/${PUUID}/ids?count=20`,
  },
  {
    name: "riot_match_detail",
    args: { region: "asia", matchId: MATCH_ID },
    url: `https://asia.api.riotgames.com/lol/match/v5/matches/${MATCH_ID}`,
  },
  {
    name: "riot_match_timeline",
    args: { region: "asia", matchId: MATCH_ID },
    url: `https://asia.api.riotgames.com/lol/match/v5/matches/${MATCH_ID}/timeline`,
  },
  {
    name: "riot_top_masteries",
    args: { platform: "na1", puuid: PUUID },
    url: `https://na1.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${PUUID}/top?count=5`,
  },
  {
    name: "riot_league_entries_by_puuid",
    args: { platform: "euw1", puuid: PUUID },
    url: `https://euw1.api.riotgames.com/lol/league/v4/entries/by-puuid/${PUUID}`,
  },
  {
    name: "riot_challenger_league",
    args: { platform: "kr", queue: "RANKED_SOLO_5x5" },
    url: "https://kr.api.riotgames.com/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5",
  },
  {
    name: "riot_active_game",
    args: { platform: "jp1", puuid: PUUID },
    url: `https://jp1.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/${PUUID}`,
  },
  {
    name: "riot_platform_status",
    args: { platform: "tr1" },
    url: "https://tr1.api.riotgames.com/lol/status/v4/platform-data",
  },
  {
    name: "riot_champion_rotations",
    args: { platform: "ph2" },
    url: "https://ph2.api.riotgames.com/lol/platform/v3/champion-rotations",
  },
];

const INVALID = [
  { name: "riot_account_by_riot_id", args: { region: "na1", gameName: "Name", tagLine: "KR1" } },
  { name: "riot_account_by_puuid", args: { region: "sea", puuid: PUUID } },
  { name: "riot_summoner_by_puuid", args: { platform: "americas", puuid: PUUID } },
  { name: "riot_summoner_by_puuid", args: { platform: "kr", puuid: "short" } },
  { name: "riot_match_detail", args: { region: "korea", matchId: MATCH_ID } },
  { name: "riot_match_detail", args: { region: "asia", matchId: "kr_1234" } },
  { name: "riot_match_timeline", args: { region: "asia", matchId: "KR-1234" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "", tagLine: "KR1" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "   ", tagLine: "KR1" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "a".repeat(17), tagLine: "KR1" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "Name", tagLine: "AB" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "Name", tagLine: "ABCDEF" } },
  { name: "riot_account_by_riot_id", args: { region: "asia", gameName: "Name", tagLine: "K-1" } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, count: 0 } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, count: 101 } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, count: 2.5 } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, count: "5" } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, start: -1 } },
  { name: "riot_match_ids_by_puuid", args: { region: "asia", puuid: PUUID, type: "custom" } },
  { name: "riot_top_masteries", args: { platform: "na1", puuid: PUUID, count: 21 } },
  { name: "riot_challenger_league", args: { platform: "kr", queue: "RANKED_SOLO" } },
  { name: "riot_platform_status", args: { platform: "na1", extra: true } },
  { name: "riot_platform_status", args: {} },
  { name: "riot_match_detail", args: { region: "asia", matchId: MATCH_ID, unexpected: "x" } },
];

test("initialize negotiates the protocol version and advertises tools capability", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  const latest = await rpc(mcp, "initialize", { protocolVersion: "2025-06-18", capabilities: {} });
  assert.equal(latest.jsonrpc, "2.0");
  assert.equal(latest.id, 1);
  assert.equal(latest.result.protocolVersion, "2025-06-18");
  assert.equal((await rpc(mcp, "initialize", { protocolVersion: "2025-03-26" })).result.protocolVersion, "2025-03-26");
  assert.equal((await rpc(mcp, "initialize", { protocolVersion: "2024-11-05" })).result.protocolVersion, "2024-11-05");
  assert.equal((await rpc(mcp, "initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "2025-06-18");
  assert.equal((await rpc(mcp, "initialize", {})).result.protocolVersion, "2025-06-18");
  assert.deepEqual(latest.result.capabilities, { tools: {} });
  assert.deepEqual(latest.result.serverInfo, { name: "c9-riot-mcp", version: "1.0.0" });
});

test("ping returns an empty result", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  const response = await rpc(mcp, "ping", {});
  assert.deepEqual(response.result, {});
});

test("notifications/initialized returns null through handleMessage and HTTP 202 with empty body", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  assert.equal(await mcp.handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  await withServer(mcp, async (port) => {
    const response = await send(port, { body: { jsonrpc: "2.0", method: "notifications/initialized" } });
    assert.equal(response.status, 202);
    assert.equal(response.body, "");
  });
});

test("tools/list returns exactly the 12 read-only Riot tools", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  const response = await rpc(mcp, "tools/list", {});
  const names = response.result.tools.map((tool) => tool.name);
  assert.deepEqual(names, [
    "riot_account_by_riot_id",
    "riot_account_by_puuid",
    "riot_summoner_by_puuid",
    "riot_match_ids_by_puuid",
    "riot_match_detail",
    "riot_match_timeline",
    "riot_top_masteries",
    "riot_league_entries_by_puuid",
    "riot_challenger_league",
    "riot_active_game",
    "riot_platform_status",
    "riot_champion_rotations",
  ]);
  assert.equal(names.length, 12);
  assert.ok(names.every((name) => !/tournament|stub/i.test(name)));
  for (const tool of response.result.tools) {
    assert.equal(typeof tool.description, "string");
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  assert.deepEqual(response.result.tools, RIOT_MCP_TOOLS);
});

for (const route of ROUTES) {
  test(`${route.name} calls the expected host and path with the X-Riot-Token header`, async () => {
    const { calls, fetchImpl } = fakeFetch();
    const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
    const response = await callTool(mcp, route.name, route.args);
    assert.equal(response.result.isError, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, route.url);
    assert.deepEqual(calls[0].options.headers, { "X-Riot-Token": KEY, Accept: "application/json" });
  });
}

for (const { name, args } of INVALID) {
  test(`rejects ${name} with invalid arguments ${JSON.stringify(args)} before any fetch`, async () => {
    const { calls, fetchImpl } = fakeFetch();
    const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
    const response = await callTool(mcp, name, args);
    assert.equal(response.result.isError, true);
    assert.equal(calls.length, 0);
  });
}

test("global tier allows 20 calls per second and rejects the 21st until the window passes", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 20; i += 1) {
    const response = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(i) });
    assert.equal(response.result.isError, undefined);
  }
  const limited = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(20) });
  assert.equal(limited.result.isError, true);
  assert.equal(toolPayload(limited).error, "rate_limited");
  assert.equal(toolPayload(limited).retryAfterSeconds, 1);
  assert.equal(calls.length, 20);
  clock.advance(1000);
  const allowed = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(20) });
  assert.equal(allowed.result.isError, undefined);
  assert.equal(calls.length, 21);
});

test("global tier enforces 100 calls per two minutes with spaced calls", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 100; i += 1) {
    clock.set(i * 1100);
    const response = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(i) });
    assert.equal(response.result.isError, undefined, `call ${i}`);
  }
  clock.set(100 * 1100);
  const limited = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(100) });
  assert.equal(toolPayload(limited).error, "rate_limited");
  assert.equal(toolPayload(limited).retryAfterSeconds, 10);
  assert.equal(calls.length, 100);
  clock.set(120000);
  const allowed = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(100) });
  assert.equal(allowed.result.isError, undefined);
  assert.equal(calls.length, 101);
});

test("challenger calls spaced 1000 ms apart all pass the per-method tier", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 30; i += 1) {
    clock.set(i * 1000);
    const response = await callTool(mcp, "riot_challenger_league", {
      platform: PLATFORMS[i % PLATFORMS.length],
      queue: QUEUES[Math.floor(i / PLATFORMS.length)],
    });
    assert.equal(response.result.isError, undefined, `call ${i}`);
  }
  assert.equal(calls.length, 30);
});

test("per-method tier rejects the 31st challenger call within 10 seconds of 30 calls", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 30; i += 1) {
    clock.set(i * 300);
    const response = await callTool(mcp, "riot_challenger_league", {
      platform: PLATFORMS[i % PLATFORMS.length],
      queue: QUEUES[Math.floor(i / PLATFORMS.length)],
    });
    assert.equal(response.result.isError, undefined, `call ${i}`);
  }
  clock.set(9000);
  const limited = await callTool(mcp, "riot_challenger_league", { platform: "vn2", queue: "RANKED_FLEX_SR" });
  assert.equal(toolPayload(limited).error, "rate_limited");
  assert.equal(toolPayload(limited).retryAfterSeconds, 1);
  assert.equal(calls.length, 30);
  clock.set(10000);
  const allowed = await callTool(mcp, "riot_challenger_league", { platform: "vn2", queue: "RANKED_FLEX_SR" });
  assert.equal(allowed.result.isError, undefined);
  assert.equal(calls.length, 31);
});

test("RIOT_RATE_LIMITS holds the documented tier values", () => {
  assert.deepEqual(RIOT_RATE_LIMITS.global, [
    { windowMs: 1000, max: 20 },
    { windowMs: 120000, max: 100 },
  ]);
  assert.deepEqual(RIOT_RATE_LIMITS.methods.leagueChallenger, [
    { windowMs: 10000, max: 30 },
    { windowMs: 600000, max: 500 },
  ]);
  assert.deepEqual(RIOT_RATE_LIMITS.methods.summonerByPuuid, [{ windowMs: 60000, max: 1600 }]);
  assert.deepEqual(RIOT_RATE_LIMITS.methods.match, [{ windowMs: 10000, max: 2000 }]);
  assert.deepEqual(RIOT_RATE_LIMITS.methods.spectator, [{ windowMs: 10000, max: 3000 }]);
});

test("upstream 429 with Retry-After 5 blocks the method locally until five seconds pass", async () => {
  const clock = makeClock();
  const responses = [jsonResponse(429, {}, { "Retry-After": "5" }), jsonResponse(200, { metadata: {} })];
  const { calls, fetchImpl } = fakeFetch(() => responses.shift());
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  const limited = await callTool(mcp, "riot_match_detail", { region: "asia", matchId: MATCH_ID });
  assert.equal(toolPayload(limited).error, "rate_limited");
  assert.equal(toolPayload(limited).retryAfterSeconds, 5);
  assert.equal(calls.length, 1);
  clock.advance(1000);
  const blocked = await callTool(mcp, "riot_match_detail", { region: "asia", matchId: "KR_7654321" });
  assert.equal(toolPayload(blocked).error, "rate_limited");
  assert.equal(toolPayload(blocked).retryAfterSeconds, 4);
  assert.equal(calls.length, 1);
  clock.set(5000);
  const allowed = await callTool(mcp, "riot_match_detail", { region: "asia", matchId: "KR_7654321" });
  assert.equal(allowed.result.isError, undefined);
  assert.equal(calls.length, 2);
});

test("upstream 429 without a valid Retry-After defaults to one second", async () => {
  const { fetchImpl } = fakeFetch(() => jsonResponse(429, {}));
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
  const limited = await callTool(mcp, "riot_platform_status", { platform: "kr" });
  assert.equal(toolPayload(limited).error, "rate_limited");
  assert.equal(toolPayload(limited).retryAfterSeconds, 1);
});

test("match detail is cached for 24 hours and cache hits skip upstream", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch(() => jsonResponse(200, { metadata: { matchId: MATCH_ID } }));
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  const first = await callTool(mcp, "riot_match_detail", { region: "asia", matchId: MATCH_ID });
  const second = await callTool(mcp, "riot_match_detail", { region: "asia", matchId: MATCH_ID });
  assert.equal(calls.length, 1);
  assert.deepEqual(second, first);
  clock.set(23 * HOUR);
  await callTool(mcp, "riot_match_detail", { region: "asia", matchId: MATCH_ID });
  assert.equal(calls.length, 1);
  clock.set(25 * HOUR);
  await callTool(mcp, "riot_match_detail", { region: "asia", matchId: MATCH_ID });
  assert.equal(calls.length, 2);
});

test("spectator active game is cached for 15 seconds", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch(() => jsonResponse(200, { gameId: 1 }));
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  await callTool(mcp, "riot_active_game", { platform: "kr", puuid: PUUID });
  clock.set(14000);
  await callTool(mcp, "riot_active_game", { platform: "kr", puuid: PUUID });
  assert.equal(calls.length, 1);
  clock.set(16000);
  await callTool(mcp, "riot_active_game", { platform: "kr", puuid: PUUID });
  assert.equal(calls.length, 2);
});

test("cache hits do not consume rate-limit budget", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 20; i += 1) {
    await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(i) });
  }
  assert.equal(calls.length, 20);
  for (let i = 0; i < 5; i += 1) {
    const cached = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(0) });
    assert.equal(cached.result.isError, undefined);
  }
  assert.equal(calls.length, 20);
  const limited = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(20) });
  assert.equal(toolPayload(limited).error, "rate_limited");
});

test("cache holds at most 500 entries and evicts the oldest", async () => {
  const clock = makeClock();
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: clock.now });
  for (let i = 0; i < 501; i += 1) {
    clock.set(i * 1300);
    const response = await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(i) });
    assert.equal(response.result.isError, undefined, `call ${i}`);
  }
  assert.equal(calls.length, 501);
  await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(500) });
  assert.equal(calls.length, 501);
  await callTool(mcp, "riot_account_by_puuid", { region: "asia", puuid: puuidFor(0) });
  assert.equal(calls.length, 502);
});

test("non-200 responses are not cached", async () => {
  const responses = [jsonResponse(500, {}), jsonResponse(200, { ok: true })];
  const { calls, fetchImpl } = fakeFetch(() => responses.shift());
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
  const failed = await callTool(mcp, "riot_platform_status", { platform: "kr" });
  assert.equal(failed.result.isError, true);
  assert.equal(toolPayload(failed).error, "upstream_error");
  assert.equal(toolPayload(failed).status, 500);
  const ok = await callTool(mcp, "riot_platform_status", { platform: "kr" });
  assert.equal(ok.result.isError, undefined);
  assert.equal(calls.length, 2);
  await callTool(mcp, "riot_platform_status", { platform: "kr" });
  assert.equal(calls.length, 2);
});

test("upstream status codes map to the documented tool error codes", async () => {
  const cases = [
    [404, "not_found"],
    [401, "upstream_auth_error"],
    [403, "upstream_auth_error"],
    [503, "upstream_error"],
  ];
  for (const [status, error] of cases) {
    const { fetchImpl } = fakeFetch(() => jsonResponse(status, {}));
    const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
    const response = await callTool(mcp, "riot_platform_status", { platform: "kr" });
    assert.equal(response.result.isError, true);
    assert.equal(toolPayload(response).error, error);
  }
});

test("network failures map to upstream_unreachable", async () => {
  const fetchImpl = async () => {
    throw new TypeError("fetch failed");
  };
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
  const response = await callTool(mcp, "riot_platform_status", { platform: "kr" });
  assert.equal(response.result.isError, true);
  assert.equal(toolPayload(response).error, "upstream_unreachable");
});

test("successful responses return the parsed upstream JSON as text", async () => {
  const body = { puuid: PUUID, gameName: "Name", tagLine: "KR1" };
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl: async () => jsonResponse(200, body), now: makeClock().now });
  const response = await callTool(mcp, "riot_account_by_puuid", { region: "europe", puuid: PUUID });
  assert.deepEqual(response.result.content, [{ type: "text", text: JSON.stringify(body) }]);
});

test("missing API key returns a tool error without fetching and tools/list still works", async () => {
  for (const apiKey of [undefined, ""]) {
    const { calls, fetchImpl } = fakeFetch();
    const mcp = createRiotMcp({ apiKey, fetchImpl, now: makeClock().now });
    const response = await callTool(mcp, "riot_platform_status", { platform: "kr" });
    assert.equal(response.result.isError, true);
    assert.equal(toolPayload(response).message, "RIOT_API_KEY is not configured");
    assert.equal(calls.length, 0);
    const list = await rpc(mcp, "tools/list", {});
    assert.equal(list.result.tools.length, 12);
    const init = await rpc(mcp, "initialize", { protocolVersion: "2025-06-18" });
    assert.equal(init.result.protocolVersion, "2025-06-18");
  }
});

test("handleHttp rejects non-POST methods with 405 and Allow: POST", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  await withServer(mcp, async (port) => {
    const response = await send(port, { method: "GET" });
    assert.equal(response.status, 405);
    assert.equal(response.headers.allow, "POST");
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(JSON.parse(response.body).error.code, -32600);
  });
});

test("handleHttp returns 400 with JSON-RPC parse error -32700 for invalid JSON", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  await withServer(mcp, async (port) => {
    const response = await send(port, { body: "{not json" });
    assert.equal(response.status, 400);
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(JSON.parse(response.body).error.code, -32700);
  });
});

test("handleHttp returns 413 when the body exceeds maxBodyBytes", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  await withServer(mcp, async (port) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", padding: "x".repeat(70000) });
    const response = await send(port, { body });
    assert.equal(response.status, 413);
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
  });
});

test("handleHttp returns JSON-RPC results with the JSON content type and no CORS headers", async () => {
  const mcp = createRiotMcp({ apiKey: KEY });
  await withServer(mcp, async (port) => {
    const response = await send(port, { body: { jsonrpc: "2.0", id: 7, method: "ping" } });
    assert.equal(response.status, 200);
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(response.headers["access-control-allow-origin"], undefined);
    assert.deepEqual(JSON.parse(response.body), { jsonrpc: "2.0", id: 7, result: {} });
  });
});

test("unknown methods return -32601 and unknown tools return -32602 without fetching", async () => {
  const { calls, fetchImpl } = fakeFetch();
  const mcp = createRiotMcp({ apiKey: KEY, fetchImpl, now: makeClock().now });
  const method = await rpc(mcp, "resources/list", {});
  assert.equal(method.error.code, -32601);
  const tool = await callTool(mcp, "riot_tournament_create", {});
  assert.equal(tool.error.code, -32602);
  assert.equal(tool.result, undefined);
  assert.equal(calls.length, 0);
});

test("the API key never appears in URLs, headers other than the token, or tool output", async () => {
  const secret = "RGAPI-leak-canary-9f8e7d6c5b4a3210";
  const { calls, fetchImpl } = fakeFetch(() => jsonResponse(401, { status: { message: "Unauthorized" } }));
  const mcp = createRiotMcp({ apiKey: secret, fetchImpl, now: makeClock().now });
  const denied = await callTool(mcp, "riot_summoner_by_puuid", { platform: "kr", puuid: PUUID });
  assert.equal(toolPayload(denied).error, "upstream_auth_error");
  assert.equal(JSON.stringify(denied).includes(secret), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.includes(secret), false);
  assert.equal(calls[0].options.headers["X-Riot-Token"], secret);

  const failing = createRiotMcp({
    apiKey: secret,
    fetchImpl: async () => {
      throw new Error(`socket failed with ${secret}`);
    },
    now: makeClock().now,
  });
  const unreachable = await callTool(failing, "riot_summoner_by_puuid", { platform: "kr", puuid: PUUID });
  assert.equal(toolPayload(unreachable).error, "upstream_unreachable");
  assert.equal(JSON.stringify(unreachable).includes(secret), false);
});
