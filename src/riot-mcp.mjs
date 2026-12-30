const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const REGIONS = ["americas", "asia", "europe"];
const MATCH_REGIONS = ["americas", "asia", "europe", "sea"];
const PLATFORMS = ["br1", "eun1", "euw1", "jp1", "kr", "la1", "la2", "na1", "oc1", "tr1", "ru", "ph2", "sg2", "th2", "tw2", "vn2"];

export const RIOT_RATE_LIMITS = {
  global: [
    { windowMs: 1000, max: 20 },
    { windowMs: 120000, max: 100 },
  ],
  methods: {
    leagueChallenger: [
      { windowMs: 10000, max: 30 },
      { windowMs: 600000, max: 500 },
    ],
    summonerByPuuid: [{ windowMs: 60000, max: 1600 }],
    match: [{ windowMs: 10000, max: 2000 }],
    spectator: [{ windowMs: 10000, max: 3000 }],
  },
};

const TTL = {
  account: 3600000,
  summoner: 3600000,
  matchIds: 300000,
  matchImmutable: 86400000,
  mastery: 600000,
  leagueEntries: 300000,
  leagueChallenger: 300000,
  spectator: 15000,
  status: 60000,
  rotations: 3600000,
};

const CACHE_LIMIT = 500;
const LONGEST_WINDOW_MS = Math.max(
  ...RIOT_RATE_LIMITS.global.map((limit) => limit.windowMs),
  ...Object.values(RIOT_RATE_LIMITS.methods).flat().map((limit) => limit.windowMs),
);

const enc = encodeURIComponent;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const query = (params) => {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
};

const prop = (schema, check) => ({ schema, check });
const oneOf = (values) => prop({ type: "string", enum: values }, (value) => typeof value === "string" && values.includes(value));
const pattern = (source) => {
  const regex = new RegExp(source);
  return prop({ type: "string", pattern: source }, (value) => typeof value === "string" && regex.test(value));
};
const range = (minimum, maximum, extra = {}) =>
  prop({ type: "integer", minimum, maximum, ...extra }, (value) => Number.isInteger(value) && value >= minimum && value <= maximum);

const REGION = oneOf(REGIONS);
const MATCH_REGION = oneOf(MATCH_REGIONS);
const PLATFORM = oneOf(PLATFORMS);
const PUUID = pattern("^[A-Za-z0-9_-]{50,100}$");
const MATCH_ID = pattern("^[A-Z0-9]+_\\d+$");
const TAG_LINE = pattern("^[A-Za-z0-9]{3,5}$");
const GAME_NAME = prop(
  { type: "string", minLength: 1, maxLength: 16 },
  (value) => typeof value === "string" && [...value].length >= 1 && [...value].length <= 16 && value.trim() !== "",
);
const START = prop({ type: "integer", minimum: 0 }, (value) => Number.isInteger(value) && value >= 0);
const QUEUE_ID = prop({ type: "integer" }, (value) => Number.isInteger(value));
const MATCH_TYPE = oneOf(["ranked", "normal", "tourney", "tutorial"]);
const CHALLENGER_QUEUE = oneOf(["RANKED_SOLO_5x5", "RANKED_FLEX_SR"]);

const RAW_TOOLS = [
  {
    name: "riot_account_by_riot_id",
    description: "Look up a Riot account by gameName and tagLine (account-v1, read-only)",
    host: "regional",
    props: { region: REGION, gameName: GAME_NAME, tagLine: TAG_LINE },
    required: ["region", "gameName", "tagLine"],
    ttl: TTL.account,
    path: (args) => `/riot/account/v1/accounts/by-riot-id/${enc(args.gameName)}/${enc(args.tagLine)}`,
  },
  {
    name: "riot_account_by_puuid",
    description: "Look up a Riot account by PUUID (account-v1, read-only)",
    host: "regional",
    props: { region: REGION, puuid: PUUID },
    required: ["region", "puuid"],
    ttl: TTL.account,
    path: (args) => `/riot/account/v1/accounts/by-puuid/${enc(args.puuid)}`,
  },
  {
    name: "riot_summoner_by_puuid",
    description: "Look up a summoner by PUUID (summoner-v4, read-only)",
    host: "platform",
    props: { platform: PLATFORM, puuid: PUUID },
    required: ["platform", "puuid"],
    ttl: TTL.summoner,
    rateKey: "summonerByPuuid",
    path: (args) => `/lol/summoner/v4/summoners/by-puuid/${enc(args.puuid)}`,
  },
  {
    name: "riot_match_ids_by_puuid",
    description: "List match IDs for a PUUID (match-v5, read-only)",
    host: "regional",
    props: {
      region: MATCH_REGION,
      puuid: PUUID,
      start: START,
      count: range(1, 100, { default: 20 }),
      queue: QUEUE_ID,
      type: MATCH_TYPE,
    },
    required: ["region", "puuid"],
    ttl: TTL.matchIds,
    rateKey: "match",
    path: (args) =>
      `/lol/match/v5/matches/by-puuid/${enc(args.puuid)}/ids${query({
        start: args.start,
        count: args.count ?? 20,
        queue: args.queue,
        type: args.type,
      })}`,
  },
  {
    name: "riot_match_detail",
    description: "Fetch Match-V5 metadata and participant stats by matchId (read-only)",
    host: "regional",
    props: { region: MATCH_REGION, matchId: MATCH_ID },
    required: ["region", "matchId"],
    ttl: TTL.matchImmutable,
    rateKey: "match",
    path: (args) => `/lol/match/v5/matches/${enc(args.matchId)}`,
  },
  {
    name: "riot_match_timeline",
    description: "Fetch Match-V5 frame timeline by matchId (read-only)",
    host: "regional",
    props: { region: MATCH_REGION, matchId: MATCH_ID },
    required: ["region", "matchId"],
    ttl: TTL.matchImmutable,
    rateKey: "match",
    path: (args) => `/lol/match/v5/matches/${enc(args.matchId)}/timeline`,
  },
  {
    name: "riot_top_masteries",
    description: "Fetch top champion masteries for a PUUID (champion-mastery-v4, read-only)",
    host: "platform",
    props: { platform: PLATFORM, puuid: PUUID, count: range(1, 20, { default: 5 }) },
    required: ["platform", "puuid"],
    ttl: TTL.mastery,
    path: (args) =>
      `/lol/champion-mastery/v4/champion-masteries/by-puuid/${enc(args.puuid)}/top${query({ count: args.count ?? 5 })}`,
  },
  {
    name: "riot_league_entries_by_puuid",
    description: "Fetch ranked league entries for a PUUID (league-v4, read-only)",
    host: "platform",
    props: { platform: PLATFORM, puuid: PUUID },
    required: ["platform", "puuid"],
    ttl: TTL.leagueEntries,
    path: (args) => `/lol/league/v4/entries/by-puuid/${enc(args.puuid)}`,
  },
  {
    name: "riot_challenger_league",
    description: "Fetch the Challenger league for a ranked queue (league-v4, read-only)",
    host: "platform",
    props: { platform: PLATFORM, queue: CHALLENGER_QUEUE },
    required: ["platform", "queue"],
    ttl: TTL.leagueChallenger,
    rateKey: "leagueChallenger",
    path: (args) => `/lol/league/v4/challengerleagues/by-queue/${enc(args.queue)}`,
  },
  {
    name: "riot_active_game",
    description: "Fetch the active game for a PUUID (spectator-v5, read-only)",
    host: "platform",
    props: { platform: PLATFORM, puuid: PUUID },
    required: ["platform", "puuid"],
    ttl: TTL.spectator,
    rateKey: "spectator",
    path: (args) => `/lol/spectator/v5/active-games/by-summoner/${enc(args.puuid)}`,
  },
  {
    name: "riot_platform_status",
    description: "Fetch platform status data (lol-status-v4, read-only)",
    host: "platform",
    props: { platform: PLATFORM },
    required: ["platform"],
    ttl: TTL.status,
    path: () => "/lol/status/v4/platform-data",
  },
  {
    name: "riot_champion_rotations",
    description: "Fetch free champion rotations (champion-v3, read-only)",
    host: "platform",
    props: { platform: PLATFORM },
    required: ["platform"],
    ttl: TTL.rotations,
    path: () => "/lol/platform/v3/champion-rotations",
  },
];

const TOOL_DEFS = RAW_TOOLS.map((def) => ({
  ...def,
  inputSchema: {
    type: "object",
    properties: Object.fromEntries(Object.entries(def.props).map(([name, spec]) => [name, spec.schema])),
    required: def.required,
    additionalProperties: false,
  },
}));

const TOOLS_BY_NAME = new Map(TOOL_DEFS.map((def) => [def.name, def]));

export const RIOT_MCP_TOOLS = TOOL_DEFS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));

const initializeResult = (params) => ({
  protocolVersion: PROTOCOL_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
  capabilities: { tools: {} },
  serverInfo: { name: "c9-riot-mcp", version: "1.0.0" },
});

const baseUrl = (def, args) =>
  `https://${def.host === "platform" ? args.platform : args.region}.api.riotgames.com`;

const validateArgs = (def, args) => {
  if (!isObject(args)) return "arguments must be an object";
  for (const name of Object.keys(args)) {
    if (!Object.hasOwn(def.props, name)) return `unknown argument: ${name}`;
  }
  for (const name of def.required) {
    if (args[name] === undefined) return `missing argument: ${name}`;
  }
  for (const [name, spec] of Object.entries(def.props)) {
    if (args[name] !== undefined && !spec.check(args[name])) return `invalid argument: ${name}`;
  }
  return null;
};

const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const toolResult = (id, data) => rpcResult(id, { content: [{ type: "text", text: JSON.stringify(data) }] });
const toolError = (id, error, message, extra = {}) =>
  rpcResult(id, { content: [{ type: "text", text: JSON.stringify({ error, message, ...extra }) }], isError: true });

const headerOf = (res, name) => (typeof res.headers?.get === "function" ? res.headers.get(name) : res.headers?.[name]);
const retryAfterOf = (res) => {
  const seconds = Number(String(headerOf(res, "Retry-After") ?? "").trim() || NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : 1;
};

const createRateLimiter = (now) => {
  const logs = new Map();
  const blockedUntil = new Map();

  const recent = (key, time) => (logs.get(key) ?? []).filter((stamp) => time - stamp < LONGEST_WINDOW_MS);

  const waitFor = (stamps, limits, time) => {
    let wait = 0;
    for (const { windowMs, max } of limits) {
      const inWindow = stamps.filter((stamp) => time - stamp < windowMs);
      if (inWindow.length >= max) wait = Math.max(wait, inWindow[inWindow.length - max] + windowMs - time);
    }
    return wait;
  };

  return {
    acquire(blockKey, methodKey) {
      const time = now();
      const blocked = (blockedUntil.get(blockKey) ?? 0) - time;
      if (blocked > 0) return { ok: false, retryAfterSeconds: Math.ceil(blocked / 1000) };
      const globalStamps = recent("global", time);
      const methodStamps = methodKey ? recent(methodKey, time) : [];
      const wait = Math.max(
        waitFor(globalStamps, RIOT_RATE_LIMITS.global, time),
        methodKey ? waitFor(methodStamps, RIOT_RATE_LIMITS.methods[methodKey], time) : 0,
      );
      if (wait > 0) return { ok: false, retryAfterSeconds: Math.ceil(wait / 1000) };
      globalStamps.push(time);
      logs.set("global", globalStamps);
      if (methodKey) {
        methodStamps.push(time);
        logs.set(methodKey, methodStamps);
      }
      return { ok: true };
    },
    block(blockKey, until) {
      blockedUntil.set(blockKey, until);
    },
  };
};

const readBody = async (req, limit) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  return size > limit ? null : Buffer.concat(chunks).toString("utf8");
};

const sendJson = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(body === null ? undefined : JSON.stringify(body));
};

export function createRiotMcp({ apiKey, fetchImpl = fetch, now = () => Date.now(), maxBodyBytes = 65536 } = {}) {
  const hasKey = typeof apiKey === "string" && apiKey.trim() !== "";
  const cache = new Map();
  const limiter = createRateLimiter(now);

  const readCache = (url, time) => {
    const entry = cache.get(url);
    if (entry === undefined) return undefined;
    if (time < entry.expiresAt) return entry.data;
    cache.delete(url);
    return undefined;
  };

  const remember = (url, data, ttl, time) => {
    cache.delete(url);
    cache.set(url, { data, expiresAt: time + ttl });
    while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  };

  const callTool = async (id, params) => {
    if (!isObject(params) || typeof params.name !== "string") return rpcError(id, -32602, "Invalid params");
    const def = TOOLS_BY_NAME.get(params.name);
    if (!def) return rpcError(id, -32602, "Unknown tool");
    const args = params.arguments ?? {};
    const problem = validateArgs(def, args);
    if (problem) return toolError(id, "invalid_arguments", problem);
    if (!hasKey) return toolError(id, "not_configured", "RIOT_API_KEY is not configured");
    const url = `${baseUrl(def, args)}${def.path(args)}`;
    const time = now();
    const cached = readCache(url, time);
    if (cached !== undefined) return toolResult(id, cached);
    const blockKey = def.rateKey ?? def.name;
    const gate = limiter.acquire(blockKey, def.rateKey);
    if (!gate.ok) {
      return toolError(id, "rate_limited", "Local rate limit reached", { retryAfterSeconds: gate.retryAfterSeconds });
    }
    let res;
    try {
      res = await fetchImpl(url, { headers: { "X-Riot-Token": apiKey, Accept: "application/json" } });
    } catch {
      return toolError(id, "upstream_unreachable", "Riot API is unreachable");
    }
    const receivedAt = now();
    const status = res.status;
    if (status === 429) {
      const retryAfterSeconds = retryAfterOf(res);
      limiter.block(blockKey, receivedAt + retryAfterSeconds * 1000);
      return toolError(id, "rate_limited", "Riot API rate limit reached", { retryAfterSeconds });
    }
    if (status === 404) return toolError(id, "not_found", "Resource not found");
    if (status === 401 || status === 403) {
      return toolError(id, "upstream_auth_error", "Riot API rejected the configured API key");
    }
    if (!(res.ok ?? (status >= 200 && status < 300))) {
      return toolError(id, "upstream_error", "Riot API request failed", { status });
    }
    let data;
    try {
      data = await res.json();
    } catch {
      return toolError(id, "upstream_error", "Riot API returned an invalid JSON body", { status });
    }
    if (status === 200) remember(url, data, def.ttl, receivedAt);
    return toolResult(id, data);
  };

  const handleMessage = (message) => {
    if (!isObject(message)) return rpcError(null, -32600, "Invalid Request");
    const { id, method, params } = message;
    if (id === undefined || method === "notifications/initialized") return null;
    if (method === "initialize") return rpcResult(id, initializeResult(params));
    if (method === "ping") return rpcResult(id, {});
    if (method === "tools/list") return rpcResult(id, { tools: RIOT_MCP_TOOLS });
    if (method === "tools/call") return callTool(id, params);
    return rpcError(id, -32601, "Method not found");
  };

  const handleHttp = async (req, res) => {
    if (req.method !== "POST") {
      sendJson(res, 405, rpcError(null, -32600, "Method not allowed"), { Allow: "POST" });
      return;
    }
    const text = await readBody(req, maxBodyBytes);
    if (text === null) {
      sendJson(res, 413, rpcError(null, -32600, "Payload too large"));
      return;
    }
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      sendJson(res, 400, rpcError(null, -32700, "Parse error"));
      return;
    }
    if (!isObject(message)) {
      sendJson(res, 400, rpcError(null, -32600, "Invalid Request"));
      return;
    }
    let response;
    try {
      response = await handleMessage(message);
    } catch {
      response = rpcError(message.id ?? null, -32603, "Internal error");
    }
    if (response === null) {
      sendJson(res, 202, null);
      return;
    }
    sendJson(res, 200, response);
  };

  return { handleHttp, handleMessage };
}
