import { createSession, restoreSession, submitForecast, toPublicSession } from "./session.mjs";
import { buildProfileSummary } from "./profile.mjs";
import { buildChampionCatalog, buildChampionDetail } from "./champions.mjs";
import { getItemData, ITEM_DATA_LIMITATIONS } from "./items.mjs";
import { buildTeamItems } from "./teamItems.mjs";

export async function handleApiRequest(method, pathname, body, dataset, query = {}) {
  try {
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
      status: error instanceof ApiRequestError ? error.status : 400,
      payload: { error: error.message || "Request failed." },
    };
  }
}

export function parseJsonBody(contents) {
  if (Buffer.byteLength(contents, "utf8") > 4096) {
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