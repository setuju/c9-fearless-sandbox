import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { renderTeamProfile, wilsonLowerBound } from "../public/teams.js";
import { wilsonInterval } from "../public/wilson.mjs";
import { createSandboxServer } from "../src/server.mjs";
import { buildTeamIndex } from "../src/teamIndex.mjs";

const roleData = {
  champions: {
    Ahri: { roles: ["MID"] },
    Jinx: { roles: ["BOT"] },
    Poppy: { roles: ["TOP", "JUNGLE"] },
  },
};

function makeGame(number, winnerTeamId) {
  return {
    seriesId: "wilson-series",
    gameNumber: String(number),
    eligible: true,
    winnerTeamId,
    teams: [
      { id: `kc-${number}`, name: "Karmine Corp", side: "blue" },
      { id: `c9-${number}`, name: "Cloud9 Kia", side: "red" },
    ],
    draftActions: [
      { teamId: `kc-${number}`, type: "pick", champion: "Ahri" },
      { teamId: `kc-${number}`, type: "ban", champion: "Jinx" },
      { teamId: `c9-${number}`, type: "pick", champion: "Jinx" },
    ],
    players: [
      { teamId: `kc-${number}`, name: "Alice", champion: "Ahri", participationStatus: "active" },
      { teamId: `kc-${number}`, name: "Bea", champion: "Poppy", participationStatus: "active" },
      { teamId: `kc-${number}`, name: "Bench", champion: "Ahri", participationStatus: "substitute" },
      { teamId: `c9-${number}`, name: "Casey", champion: "Jinx", participationStatus: "active" },
    ],
  };
}

class TestElement {
  constructor(tagName) {
    this.tagName = tagName.toLocaleUpperCase("en-US");
    this.className = "";
    this.children = [];
    this.attributes = {};
  }

  set textContent(value) {
    this._text = String(value ?? "");
    this.children = [];
  }

  get textContent() {
    return `${this._text ?? ""}${this.children.map((child) => child.textContent).join("")}`;
  }

  append(...children) {
    this.children.push(...children);
  }

  prepend(...children) {
    this.children.unshift(...children);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
}

test("Wilson lower bound matches the 95% reference and rejects unavailable or invalid samples", () => {
  assert.ok(Math.abs(wilsonLowerBound(5, 10, 1.96) - 0.2366) < 0.0002);
  assert.equal(wilsonLowerBound(0, 10), 0);
  assert.equal(wilsonLowerBound(10, 10), wilsonInterval(10, 10).lower);
  assert.equal(wilsonLowerBound(0, 0), null);
  assert.equal(wilsonLowerBound(11, 10), null);
  const interval = wilsonInterval(5, 10);
  assert.ok(Math.abs(interval.upper - 0.7634) < 0.0002);
});

test("team index keeps verified team, pick, ban, and player outcomes without player identifiers", () => {
  const index = buildTeamIndex([
    makeGame(1, "kc-1"),
    makeGame(2, "c9-2"),
  ], roleData);
  const kc = index.teams[0];
  const alice = kc.playerRecords.find((player) => player.name === "Alice");
  const bea = kc.playerRecords.find((player) => player.name === "Bea");

  assert.deepEqual(kc.record, { wins: 1, total: 2 });
  assert.deepEqual(kc.topPicksByRole.MID[0], {
    champion: "Ahri", count: 2, ratePerGame: 1, wins: 1, sampleSize: 2, winRate: 0.5,
  });
  assert.deepEqual(kc.topBansByRole.BOT[0], {
    champion: "Jinx", count: 2, ratePerGame: 1, wins: 1, sampleSize: 2, winRate: 0.5,
  });
  assert.equal(alice.winRate, 0.5);
  assert.equal(alice.sampleSize, 2);
  assert.deepEqual(alice.roles, ["MID"]);
  assert.deepEqual(bea.roles, []);
  assert.equal(kc.playerRecords.some((player) => player.name === "Bench"), false);
  assert.deepEqual(alice.teamBanContextByRole.BOT[0], {
    champion: "Jinx", count: 2, teamWins: 1, sampleSize: 2, winRate: 0.5,
  });
  assert.equal(JSON.stringify(index).includes("playerId"), false);
});

test("team profile shows Wilson intervals and small-sample badges for top picks, bans, and player rates", () => {
  const index = buildTeamIndex([makeGame(1, "kc-1")], roleData);
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: (tagName) => new TestElement(tagName) };
  try {
    const profile = renderTeamProfile(index.teams[0], 5, new Map());
    assert.match(profile.textContent, /95% CI:/);
    assert.match(profile.textContent, /Small Sample/);
    assert.match(profile.textContent, /Top picks by curated role tag/);
    assert.match(profile.textContent, /Top bans by champion role tag/);
    assert.match(profile.textContent, /Alice/);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("the shared Wilson helper is served to browser modules", async () => {
  const server = createSandboxServer({});
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/wilson.mjs`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/javascript/);
    assert.match(await response.text(), /export function wilsonInterval/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});