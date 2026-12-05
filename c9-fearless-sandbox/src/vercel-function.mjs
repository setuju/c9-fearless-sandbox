import { createRequire } from "node:module";
import { normalizeDataset } from "./data.mjs";
import { handleApiRequest, parseJsonBody } from "./api.mjs";

const require = createRequire(import.meta.url);
const dataset = normalizeDataset(require("./fixture-multi.json"));

export function createVercelFunction(pathname) {
  return {
    async fetch(request) {
      try {
        const body = request.method === "GET" ? {} : parseJsonBody(await request.text());
        const url = new URL(request.url);
        const requestPath = pathname === "/api/champions/:name"
          || pathname === "/api/simulator/items/:name"
          || pathname === "/api/simulator/score/:name"
          ? url.pathname
          : pathname;
        const result = await handleApiRequest(
          request.method,
          requestPath,
          body,
          dataset,
          Object.fromEntries(url.searchParams.entries()),
        );
        return new Response(JSON.stringify(result.payload), {
          status: result.status,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 400;
        return new Response(JSON.stringify({ error: error.message || "Request failed." }), {
          status,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    },
  };
}