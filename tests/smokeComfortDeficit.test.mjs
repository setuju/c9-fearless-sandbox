import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { calculateComfortDeficits, renderComfortAlerts } from "../public/teams.js";
import { buildTeamIndex } from "../src/teamIndex.mjs";

const roleData = {
  champions: Object.fromEntries(
    ["Alpha", "Bravo", "Charlie", "Delta"].map((champion) => [champion, { roles: ["TOP"] }]),
  ),
};

function game(gameNumber, picks) {
  return {
    seriesId: "comfort-series",
    gameNumber: String(gameNumber),
    eligible: true,
    teams: [
      { id: `kc-${gameNumber}`, name: "Karmine Corp" },
      { id: `c9-${gameNumber}`, name: "Cloud9 Kia" },
    ],
    draftActions: picks.map((champion) => ({ teamId: `kc-${gameNumber}`, type: "pick", champion })),
  };
}

test("team index retains full role picks with a relative-frequency comfort score", () => {
  const index = buildTeamIndex([
    game(1, ["Alpha", "Bravo", "Charlie", "Delta"]),
    game(2, ["Alpha", "Bravo", "Charlie"]),
    game(3, ["Alpha", "Bravo"]),
    game(4, ["Alpha"]),
  ], roleData);
  const topPicks = index.teams[0].picksByRole.TOP;

  assert.equal(topPicks.length, 4);
  assert.deepEqual(topPicks.slice(0, 3).map(({ champion }) => champion), ["Alpha", "Bravo", "Charlie"]);
  assert.deepEqual(topPicks.map(({ comfortScore }) => comfortScore), [100, 75, 50, 25]);
  assert.deepEqual(index.teams[0].topPicksByRole.TOP.map(({ champion }) => champion), ["Alpha", "Bravo", "Charlie"]);
});

test("comfort deficit alerts trigger at three remaining historical comfort picks, not four", () => {
  const opponent = {
    eligibleGames: 8,
    picksByRole: {
      TOP: ["A", "B", "C", "D"].map((champion) => ({ champion, comfortScore: 70 })),
      MID: ["E", "F", "G"].map((champion) => ({ champion, comfortScore: 65 })),
      JUNGLE: ["H", "I", "J", "K"].map((champion) => ({ champion, comfortScore: 65 })),
      BOT: [{ champion: "L", comfortScore: 100 }, { champion: "M", comfortScore: 64 }],
    },
  };

  assert.deepEqual(calculateComfortDeficits(opponent).map(({ role, remaining }) => ({ role, remaining })), [
    { role: "MID", remaining: 3 },
    { role: "BOT", remaining: 1 },
  ]);
  assert.deepEqual(calculateComfortDeficits(opponent, new Set(["A"])).map(({ role, remaining }) => ({ role, remaining })), [
    { role: "TOP", remaining: 3 },
    { role: "MID", remaining: 3 },
    { role: "BOT", remaining: 1 },
  ]);
});

test("the Teams renderer emits an accessible Comfort Deficit Alert badge", () => {
  const previousDocument = globalThis.document;
  class FakeElement {
    constructor(tagName) {
      this.tagName = tagName;
      this.attributes = new Map();
      this.children = [];
    }

    replaceChildren(...children) {
      this.children = children;
    }

    setAttribute(name, value) {
      this.attributes.set(name, value);
    }
  }

  globalThis.document = { createElement: (tagName) => new FakeElement(tagName) };
  try {
    const container = new FakeElement("div");
    renderComfortAlerts({
      eligibleGames: 4,
      picksByRole: { TOP: ["A", "B", "C"].map((champion) => ({ champion, comfortScore: 65 })) },
    }, new Set(), container);

    assert.equal(container.children.length, 1);
    assert.equal(container.children[0].attributes.get("role"), "alert");
    assert.equal(container.children[0].textContent, "Comfort Deficit in TOP: Opponent forced onto tier-2 picks.");
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("comfort alerts stay unavailable when there are fewer than two eligible games and are wired into the Teams page", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("../public/teams.html", import.meta.url), "utf8"),
    readFile(new URL("../public/teams.js", import.meta.url), "utf8"),
  ]);

  assert.deepEqual(calculateComfortDeficits({ eligibleGames: 1, picksByRole: { TOP: [{ champion: "A", comfortScore: 100 }] } }), []);
  assert.match(html, /Series Vulnerability/);
  assert.match(html, /id="series-opponent"/);
  assert.match(html, /historical GRID data/i);
  assert.match(html, /ban the last remaining comfort picks/i);
  assert.match(script, /calculateComfortDeficits/);
  assert.match(script, /Comfort Deficit in \$\{role\}: Opponent forced onto tier-2 picks\./);
});