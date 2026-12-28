import { createRequire } from "node:module";
import { createSession, restoreSession, submitForecast, toPublicSession } from "./session.mjs";
import { buildProfileSummary } from "./profile.mjs";
import { buildChampionCatalog, buildChampionDetail, buildSimulatorChampionCatalog } from "./champions.mjs";
import { getChampionRecommendedItemIds, getItemData, ITEM_DATA_LIMITATIONS } from "./items.mjs";
import { buildTeamItems } from "./teamItems.mjs";
import { recommendItemsForChampion } from "./itemRecommender.mjs";
import { scoreCounterCandidate } from "./counterEngine.mjs";
import { getSimulatorPickProfiles, ROLES } from "./draftEngine.mjs";
import { projectPartialDraft } from "./draftAnalytics.mjs";
import { getGridHistoryStatus, listGridGames, reconstructGridGame } from "./gridHistory.mjs";
import {
  applySimulatorAction,
  createSimulatorSession,
  resolveGameMasterTurns,
  restoreSimulatorSession,
  toPublicSimulatorSession,
} from "./simulatorSession.mjs";

const require = createRequire(import.meta.url);
const teamIndex = require("./team-index.json");

export async function handleApiRequest(method, pathname, body, dataset, query = {}) {
  try {
    if (pathname === "/api/health") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return { status: 200, payload: { status: "ok", timestamp: new Date().toISOString() } };
    }

    if (pathname === "/api/teams") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return { status: 200, payload: teamIndex };
    }

    if (pathname === "/api/grid/status") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return { status: 200, payload: await getGridHistoryStatus() };
    }

    if (pathname === "/api/grid/games") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return {
        status: 200,
        payload: await listGridGames({
          includeInvalid: ["1", "true"].includes(String(query?.includeInvalid ?? "").toLocaleLowerCase("en-US")),
          limit: query?.limit,
        }),
      };
    }

    if (pathname.startsWith("/api/grid/games/")) {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const encodedGameId = pathname.slice("/api/grid/games/".length);
      if (!encodedGameId || encodedGameId.includes("/")) return { status: 404, payload: { error: "GRID game not found." } };
      let gameId;
      try {
        gameId = decodeURIComponent(encodedGameId);
      } catch {
        return { status: 400, payload: { error: "GRID game ID is invalid." } };
      }
      if (!/^[a-z0-9-]{8,64}$/i.test(gameId)) return { status: 400, payload: { error: "GRID game ID is invalid." } };
      return { status: 200, payload: await reconstructGridGame(gameId, dataset.championRoles) };
    }

    const simulatorCatalog = getSimulatorPickProfiles(dataset.championRoles);
    if (pathname === "/api/simulator/champions") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return { status: 200, payload: await buildSimulatorChampionCatalog(simulatorCatalog) };
    }

    if (pathname === "/api/simulator/sessions") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      const itemData = await getItemData();
      const session = createSimulatorSession({
        userSide: body?.userSide,
        mode: body?.mode,
        fearlessMode: body?.fearlessMode,
        previousGames: body?.previousGames,
        coachIntent: body?.coachIntent,
        championCatalog: simulatorCatalog,
        itemCatalog: itemData.items,
      });
      return {
        status: 201,
        payload: toPublicSimulatorSession(session, simulatorCatalog, itemData.items),
      };
    }

    if (pathname === "/api/simulator/intent") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      const itemData = await getItemData();
      const session = restoreSimulatorSession(body?.sessionId, simulatorCatalog);
      const updated = applySimulatorAction(session, {
        actionType: "intent",
        coachIntent: body?.coachIntent,
      }, {
        championCatalog: simulatorCatalog,
        itemCatalog: itemData.items,
      });
      return {
        status: 200,
        payload: toPublicSimulatorSession(updated, simulatorCatalog, itemData.items),
      };
    }

    if (pathname === "/api/simulator/preview") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      if (typeof body?.sessionId !== "string" || !body.sessionId) {
        return { status: 400, payload: { error: "sessionId is required" } };
      }
      const session = restoreSimulatorSession(body.sessionId, simulatorCatalog);
      const itemData = await getItemData();
      return {
        status: 200,
        payload: projectPartialDraft(session, simulatorCatalog, itemData.items),
      };
    }

    if (pathname === "/api/simulator/action") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      const itemData = await getItemData();
      const session = restoreSimulatorSession(body?.sessionId, simulatorCatalog);
      const updated = applySimulatorAction(session, body, {
        championCatalog: simulatorCatalog,
        itemCatalog: itemData.items,
      });
      return {
        status: 200,
        payload: toPublicSimulatorSession(updated, simulatorCatalog, itemData.items),
      };
    }

    if (pathname === "/api/simulator/gamemaster-turn" || pathname === "/api/simulator/ai-turn") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      const itemData = await getItemData();
      const session = restoreSimulatorSession(body?.sessionId, simulatorCatalog);
      const updated = resolveGameMasterTurns(session, simulatorCatalog, itemData.items);
      return {
        status: 200,
        payload: toPublicSimulatorSession(updated, simulatorCatalog, itemData.items),
      };
    }

    if (pathname.startsWith("/api/simulator/items/")) {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const encodedName = pathname.slice("/api/simulator/items/".length);
      if (!encodedName || encodedName.includes("/")) return { status: 404, payload: { error: "Champion not found." } };
      let championName;
      try {
        championName = decodeURIComponent(encodedName);
      } catch {
        return { status: 400, payload: { error: "Champion name is invalid." } };
      }
      if (championName.includes("/") || championName.includes("\\")) {
        return { status: 404, payload: { error: "Champion not found." } };
      }
      const role = String(query?.role ?? "MID").trim().toLocaleUpperCase("en-US");
      if (!ROLES.includes(role)) return { status: 400, payload: { error: "Choose a valid role." } };
      const knownName = findSimulatorChampion(simulatorCatalog, championName);
      if (!knownName) return { status: 404, payload: { error: "Champion not found." } };
      championName = knownName;
      const itemData = await getItemData();
      const laneOpponentName = typeof query?.laneOpponent === "string" && query.laneOpponent
        ? query.laneOpponent
        : null;
      const allies = String(query?.allies ?? "").split(",").filter(Boolean);
      const enemies = String(query?.enemies ?? "").split(",").filter(Boolean);
      const recommendation = recommendItemsForChampion({
        championName,
        role,
        laneOpponentName,
        allyChampions: allies,
        enemyChampions: enemies,
        championCatalog: simulatorCatalog,
        itemCatalog: itemData.items,
        riotRecommendedItems: await getChampionRecommendedItemIds(championName),
      });
      return {
        status: 200,
        payload: {
          ...recommendation,
          itemCatalogAvailable: itemData.itemCatalogAvailable,
          dataLimitations: { ...ITEM_DATA_LIMITATIONS },
        },
      };
    }

    if (pathname.startsWith("/api/simulator/score/")) {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const encodedName = pathname.slice("/api/simulator/score/".length);
      if (!encodedName || encodedName.includes("/")) return { status: 404, payload: { error: "Champion not found." } };
      let candidateName;
      try {
        candidateName = decodeURIComponent(encodedName);
      } catch {
        return { status: 400, payload: { error: "Champion name is invalid." } };
      }
      if (candidateName.includes("/") || candidateName.includes("\\")) {
        return { status: 404, payload: { error: "Champion not found." } };
      }
      const role = String(query?.role ?? "MID").trim().toLocaleUpperCase("en-US");
      if (!ROLES.includes(role)) return { status: 400, payload: { error: "Choose a valid role." } };
      const knownName = findSimulatorChampion(simulatorCatalog, candidateName);
      if (!knownName) return { status: 404, payload: { error: "Champion not found." } };
      candidateName = knownName;
      const itemData = await getItemData();
      const splitNames = (value) => String(value ?? "").split(",").filter(Boolean);
      const score = scoreCounterCandidate({
        candidateName,
        laneOpponentName: typeof query?.laneOpponent === "string" && query.laneOpponent ? query.laneOpponent : null,
        role,
        allyChampions: splitNames(query?.allies),
        enemyChampions: splitNames(query?.enemies),
        championCatalog: simulatorCatalog,
        itemCatalog: itemData.items,
      });
      return { status: 200, payload: { champion: candidateName, role, ...score } };
    }

    if (pathname === "/api/items") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const { version, items, itemCatalogAvailable } = await getItemData();
      return {
        status: 200,
        payload: {
          version,
          items,
          itemCatalogAvailable,
          dataLimitations: { ...ITEM_DATA_LIMITATIONS },
        },
      };
    }

    if (pathname === "/api/team-items") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const sessionId = query?.sessionId;
      if (typeof sessionId !== "string" || !sessionId) {
        return { status: 400, payload: { error: "A draft sessionId query parameter is required." } };
      }
      const session = restoreSession(dataset, sessionId);
      return {
        status: 200,
        payload: await buildTeamItems(dataset, session, await getItemData()),
      };
    }

    if (pathname === "/api/champions") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return {
        status: 200,
        payload: await buildChampionCatalog(dataset.profile, dataset.championRoles),
      };
    }

    if (pathname.startsWith("/api/champions/")) {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      const encodedName = pathname.slice("/api/champions/".length);
      if (!encodedName || encodedName.includes("/")) return { status: 404, payload: { error: "Champion not found." } };
      let name;
      try {
        name = decodeURIComponent(encodedName);
      } catch {
        return { status: 400, payload: { error: "Champion name is invalid." } };
      }
      if (name.includes("/") || name.includes("\\")) {
        return { status: 404, payload: { error: "Champion not found." } };
      }
      const payload = await buildChampionDetail(name, dataset.profile, dataset.championRoles);
      return payload
        ? { status: 200, payload }
        : { status: 404, payload: { error: "Champion not found." } };
    }

    if (pathname === "/api/profile") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return {
        status: 200,
        payload: buildProfileSummary(dataset.profile, dataset.championRoles, dataset.seriesId),
      };
    }

    if (pathname === "/api/games") {
      if (method !== "GET") return { status: 405, payload: { error: "Method not allowed." } };
      return {
        status: 200,
        payload: {
          seriesId: dataset.seriesId,
          gameCount: dataset.games.length,
          games: dataset.games.map(({ number, actions }) => ({
            number,
            actionCount: actions.length,
          })),
        },
      };
    }

    if (pathname === "/api/sessions") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      return {
        status: 201,
        payload: toPublicSession(createSession(dataset, body?.gameNumber)),
      };
    }

    if (pathname === "/api/forecast") {
      if (method !== "POST") return { status: 405, payload: { error: "Method not allowed." } };
      const session = restoreSession(dataset, body?.sessionId);
      return { status: 200, payload: submitForecast(session, body) };
    }

    return { status: 404, payload: { error: "Not found." } };
  } catch (error) {
    return {
      status: Number.isInteger(error?.status) ? error.status : 400,
      payload: { error: error.message || "Request failed." },
    };
  }
}

function simulatorChampionKey(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function findSimulatorChampion(catalog, name) {
  const key = simulatorChampionKey(name);
  return Object.keys(catalog).find((candidate) => simulatorChampionKey(candidate) === key) ?? null;
}

export function parseJsonBody(contents) {
  if (Buffer.byteLength(contents, "utf8") > 32768) {
    throw new ApiRequestError(413, "Request body is too large.");
  }

  try {
    return JSON.parse(contents || "{}");
  } catch {
    throw new ApiRequestError(400, "Request body must be valid JSON.");
  }
}

export class ApiRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}