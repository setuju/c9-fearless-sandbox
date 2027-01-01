import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ApiRequestError, handleApiRequest, parseJsonBody } from "./api.mjs";
import { createRiotMcp } from "./riot-mcp.mjs";

const projectDirectory = dirname(dirname(fileURLToPath(import.meta.url)));
const rootFiles = new Map([
  ["/infographic", ["lol_match_event_infographic_generator.html", "text/html; charset=utf-8"]],
]);
const infographicContentSecurityPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://ddragon.leagueoflegends.com; img-src 'self' data: https://ddragon.leagueoflegends.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/glass-3d.js", ["glass-3d.js", "text/javascript; charset=utf-8"]],
  ["/slider.js", ["slider.js", "text/javascript; charset=utf-8"]],
  ["/story", ["story.html", "text/html; charset=utf-8"]],
  ["/methodology", ["methodology.html", "text/html; charset=utf-8"]],
  ["/methodology.html", ["methodology.html", "text/html; charset=utf-8"]],
  ["/story.html", ["story.html", "text/html; charset=utf-8"]],
  ["/story.js", ["story.js", "text/javascript; charset=utf-8"]],
  ["/story-charts.mjs", ["story-charts.mjs", "text/javascript; charset=utf-8"]],
  ["/story.css", ["story.css", "text/css; charset=utf-8"]],
  ["/story-guidelines.txt", ["story-guidelines.txt", "text/plain; charset=utf-8"]],
  ["/simulator", ["simulator.html", "text/html; charset=utf-8"]],
  ["/simulator.html", ["simulator.html", "text/html; charset=utf-8"]],
  ["/scenario", ["scenario.html", "text/html; charset=utf-8"]],
  ["/scenario.html", ["scenario.html", "text/html; charset=utf-8"]],
  ["/scenario.js", ["scenario.js", "text/javascript; charset=utf-8"]],
  ["/teams", ["teams.html", "text/html; charset=utf-8"]],
  ["/teams.html", ["teams.html", "text/html; charset=utf-8"]],
  ["/teams.js", ["teams.js", "text/javascript; charset=utf-8"]],
  ["/intel", ["intel.html", "text/html; charset=utf-8"]],
  ["/intel.html", ["intel.html", "text/html; charset=utf-8"]],
  ["/intel.js", ["intel.js", "text/javascript; charset=utf-8"]],
  ["/intel-format.mjs", ["intel-format.mjs", "text/javascript; charset=utf-8"]],
  ["/lol-intel.json", ["lol-intel.json", "application/json; charset=utf-8"]],
  ["/replay", ["replay.html", "text/html; charset=utf-8"]],
  ["/replay.html", ["replay.html", "text/html; charset=utf-8"]],
  ["/replay.js", ["replay.js", "text/javascript; charset=utf-8"]],
  ["/replay-playback.mjs", ["replay-playback.mjs", "text/javascript; charset=utf-8"]],
  ["/replay-charts.mjs", ["replay-charts.mjs", "text/javascript; charset=utf-8"]],
  ["/wilson.mjs", ["wilson.mjs", "text/javascript; charset=utf-8"]],
  ["/license", ["license.html", "text/html; charset=utf-8"]],
  ["/license.html", ["license.html", "text/html; charset=utf-8"]],
  ["/privacy", ["privacy.html", "text/html; charset=utf-8"]],
  ["/privacy.html", ["privacy.html", "text/html; charset=utf-8"]],
  ["/terms", ["terms.html", "text/html; charset=utf-8"]],
  ["/terms.html", ["terms.html", "text/html; charset=utf-8"]],
  ["/how-to-use", ["how-to-use.html", "text/html; charset=utf-8"]],
  ["/how-to-use.html", ["how-to-use.html", "text/html; charset=utf-8"]],
  ["/credits", ["credits.html", "text/html; charset=utf-8"]],
  ["/credits.html", ["credits.html", "text/html; charset=utf-8"]],
  ["/contact", ["contact.html", "text/html; charset=utf-8"]],
  ["/contact.html", ["contact.html", "text/html; charset=utf-8"]],
  ["/history", ["history.html", "text/html; charset=utf-8"]],
  ["/history.js", ["history.js", "text/javascript; charset=utf-8"]],
  ["/history-upload.mjs", ["history-upload.mjs", "text/javascript; charset=utf-8"]],
  ["/history-timeline.mjs", ["history-timeline.mjs", "text/javascript; charset=utf-8"]],
  ["/fzstd.mjs", ["fzstd.mjs", "text/javascript; charset=utf-8"]],
  ["/lol-telemetry.mjs", ["lol-telemetry.mjs", "text/javascript; charset=utf-8"]],
  ["/sample-replay.json", ["sample-replay.json", "application/json; charset=utf-8"]],
  ["/simulator.js", ["simulator.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
]);

export function createSandboxServer(dataset) {
  const riotMcp = createRiotMcp({ apiKey: process.env.RIOT_API_KEY });
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data: https://ddragon.leagueoflegends.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");

    try {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname === "/mcp") {
        await riotMcp.handleHttp(request, response);
        return;
      }

      if (request.method === "GET" && rootFiles.has(url.pathname)) {
        const [fileName, contentType] = rootFiles.get(url.pathname);
        const content = await readFile(join(projectDirectory, fileName));
        response.setHeader("Content-Security-Policy", infographicContentSecurityPolicy);
        response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
        response.end(content);
        return;
      }

      if (url.pathname.startsWith("/api/")) {
        const body = request.method === "GET" ? {} : await readJsonBody(request);
        const result = await handleApiRequest(
          request.method,
          url.pathname,
          body,
          dataset,
          Object.fromEntries(url.searchParams.entries()),
        );
        sendJson(response, result.status, result.payload);
        return;
      }

      if (request.method === "GET" && staticFiles.has(url.pathname)) {
        const [fileName, contentType] = staticFiles.get(url.pathname);
        const content = await readFile(join(projectDirectory, "public", fileName));
        response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
        response.end(content);
        return;
      }

      sendJson(response, 404, { error: "Not found." });
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 400;
      sendJson(response, status, { error: error.message || "Request failed." });
    }
  });
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 32768) {
      throw new ApiRequestError(413, "Request body is too large.");
    }
  }

  return parseJsonBody(body);
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}
