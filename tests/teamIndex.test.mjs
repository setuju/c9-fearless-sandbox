import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { handleApiRequest } from "../src/api.mjs";
import { buildTeamIndex, canonicalTeamName, parseCsv } from "../src/teamIndex.mjs";

const roles = {
  champions: {
    Ahri: { roles: ["MID"] },
    Aatrox: { roles: ["TOP"] },
    Poppy: { roles: ["TOP", "JUNGLE"] },
    Jinx: { roles: ["BOT"] },
    Nautilus: { roles: ["SUPPORT"] },
  },
};

function game({ seriesId, gameNumber, eligible = true, winnerTeamId = null, kcTempo = {}, actions = [] }) {
  return {
    seriesId,
    gameNumber,
    eligible,
    winnerTeamId,
    teams: [
      { id: `kc-${gameNumber}`, name: "Karmine Corp", side: "blue" },
      { id: `c9-${gameNumber}`, name: "C9 Kia", side: "red" },
    ],
    draftActions: actions.map((action) => ({
      teamId: action.team === "kc" ? `kc-${gameNumber}` : `c9-${gameNumber}`,
      type: action.type,
      champion: action.champion,
    })),
    firstObjectivesByTeam: {
      [`kc-${gameNumber}`]: kcTempo,
      [`c9-${gameNumber}`]: { firstDragonSeconds: 470 },
    },
  };
}

test("team index aggregates completed samples, role-tagged picks and bans, and per-game rates", () => {
  const index = buildTeamIndex([
    game({
      seriesId: "private-series-1",
      gameNumber: 1,
      winnerTeamId: "kc-1",
      kcTempo: { firstVoidgrubSeconds: 430, firstDragonSeconds: 520 },
      actions: [
        { team: "kc", type: "pick", champion: "Ahri" },
        { team: "kc", type: "pick", champion: "Poppy" },
        { team: "kc", type: "ban", champion: "Jinx" },
        { team: "c9", type: "pick", champion: "Aatrox" },
      ],
    }),
    game({
      seriesId: "private-series-1",
      gameNumber: 2,
      winnerTeamId: "c9-2",
      kcTempo: { firstVoidgrubSeconds: 410 },
      actions: [
        { team: "kc", type: "pick", champion: "Ahri" },
        { team: "kc", type: "ban", champion: "Jinx" },
      ],
    }),
    game({ seriesId: "private-series-2", gameNumber: 1, eligible: false, actions: [{ team: "kc", type: "pick", champion: "Ahri" }] }),
  ], roles);

  const kc = index.teams[0];
  const cloud9 = index.teams[1];
  assert.equal(kc.totalSeriesPlayed, 1);
  assert.equal(kc.eligibleGames, 2);
  assert.deepEqual(kc.topPicksByRole.MID[0], {
    champion: "Ahri", count: 2, ratePerGame: 1, wins: 1, sampleSize: 2, winRate: 0.5,
  });
  assert.deepEqual(kc.topPicksByRole.TOP[0], {
    champion: "Poppy", count: 1, ratePerGame: 0.5, wins: 1, sampleSize: 1, winRate: 1,
  });
  assert.deepEqual(kc.topPicksByRole.JUNGLE[0], {
    champion: "Poppy", count: 1, ratePerGame: 0.5, wins: 1, sampleSize: 1, winRate: 1,
  });
  assert.deepEqual(kc.topBansByRole.BOT[0], {
    champion: "Jinx", count: 2, ratePerGame: 1, wins: 1, sampleSize: 2, winRate: 0.5,
  });
  assert.equal(kc.tempoFingerprint.firstVoidgrub.averageSeconds, 420);
  assert.equal(kc.tempoFingerprint.firstVoidgrub.sampleSize, 2);
  assert.equal(kc.tempoFingerprint.firstDragon.averageSeconds, 520);
  assert.equal(kc.tempoFingerprint.firstDragon.sampleSize, 1);
  assert.deepEqual(cloud9.topPicksByRole.TOP[0], {
    champion: "Aatrox", count: 1, ratePerGame: 0.5, wins: 0, sampleSize: 1, winRate: 0,
  });
  assert.equal(cloud9.tempoFingerprint.firstDragon.averageSeconds, 470);
  assert.equal(cloud9.tempoFingerprint.firstVoidgrub.averageSeconds, null);
});

test("team index exposes only compact aggregate fields without identifiers or event rows", () => {
  const index = buildTeamIndex([
    game({ seriesId: "private-series-id", gameNumber: 7, actions: [{ team: "kc", type: "pick", champion: "Ahri" }] }),
  ], roles);
  const serialized = JSON.stringify(index);
  for (const privateValue of ["private-series-id", "kc-7", "c9-7"]) assert.equal(serialized.includes(privateValue), false);
  const inspect = (value) => {
    if (Array.isArray(value)) return value.forEach(inspect);
    if (!value || typeof value !== "object") return;
    for (const key of Object.keys(value)) {
      assert.equal(["events", "players", "seriesId", "gameId", "teamId", "playerId"].includes(key), false, `unexpected raw-data key ${key}`);
      inspect(value[key]);
    }
  };
  inspect(index);
  assert.ok(Buffer.byteLength(JSON.stringify(index)) < 100 * 1024);
});

test("CSV parser preserves quoted commas and rejects malformed rows", () => {
  assert.deepEqual(parseCsv('\uFEFFname,team\r\n"A, B","Karmine Corp"\r\n'), [{ name: "A, B", team: "Karmine Corp" }]);
  assert.throws(() => parseCsv('name\n"unterminated'), /unterminated quoted field/);
  assert.equal(canonicalTeamName("C9 Kia"), "Cloud9 Kia");
});

test("team index API serves the two aggregate profiles only", async () => {
  const response = await handleApiRequest("GET", "/api/teams", {}, {});
  assert.equal(response.status, 200);
  assert.deepEqual(response.payload.teams.map((team) => team.name), ["Karmine Corp", "Cloud9 Kia"]);
  assert.equal("events" in response.payload, false);
  assert.equal((await handleApiRequest("POST", "/api/teams", {}, {})).status, 405);
});

test("team intelligence page explains source boundaries and renders small-sample warning via safe DOM APIs", async () => {
  const [html, script, server, vercel, home, simulator, history] = await Promise.all([
    readFile(new URL("../public/teams.html", import.meta.url), "utf8"),
    readFile(new URL("../public/teams.js", import.meta.url), "utf8"),
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/simulator.html", import.meta.url), "utf8"),
    readFile(new URL("../public/history.html", import.meta.url), "utf8"),
  ]);
  assert.match(html, /href="\/teams" class="nav-link" aria-current="page">Teams/);
  assert.match(html, /Winner’s Logic/);
  assert.match(html, /not predictions or proof/);
  assert.match(script, /request\("\/api\/teams"\)/);
  assert.match(script, /request\("\/api\/champions"\)/);
  assert.match(script, /squareIconUrl/);
  assert.match(script, /Sample size too small/);
  assert.match(script, /createElement\(tag\)/);
  assert.doesNotMatch(script, /innerHTML/);
  assert.match(server, /\["\/teams", \["teams\.html"/);
  assert.match(vercel, /"source": "\/teams", "destination": "\/teams\.html"/);
  for (const page of [home, simulator, history]) assert.match(page, /href="\/teams" class="nav-link">Teams/);
});