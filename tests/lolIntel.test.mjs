import assert from "node:assert/strict";
import { test } from "node:test";
import { countRate, countText } from "../public/intel-format.mjs";
import {
  confidenceFor,
  extractSeriesFacts,
  itemIntel,
  objectiveKind,
  parseCsv,
  rateBlock,
} from "../src/lolIntel.mjs";

test("parseCsv strips a BOM, accepts CRLF, and keeps quoted commas", () => {
  const text = "\uFEFFtitle,name,other_names\r\nlol,\"Team, One\",Alpha;Beta\r\nlol,Two,\r\n";
  const { records, malformedRows } = parseCsv(text);
  assert.equal(records.length, 2);
  assert.equal(records[0].name, "Team, One");
  assert.equal(records[0].other_names, "Alpha;Beta");
  assert.equal(records[1].other_names, "");
  assert.equal(malformedRows, 0);
});

test("parseCsv counts rows whose field count does not match the header", () => {
  const { records, malformedRows } = parseCsv("a,b\n1,2\n3\n");
  assert.equal(records.length, 2);
  assert.equal(malformedRows, 1);
});

test("confidence bands follow the sample-size thresholds", () => {
  assert.equal(confidenceFor(2), "INSUFFICIENT");
  assert.equal(confidenceFor(3), "LOW");
  assert.equal(confidenceFor(8), "MEDIUM");
  assert.equal(confidenceFor(20), "HIGH");
});

test("rate blocks hide the rate and interval below three observations", () => {
  const small = rateBlock(2, 2);
  assert.equal(small.rate, null);
  assert.equal(small.wilson95, null);
  assert.equal(small.confidence, "INSUFFICIENT");

  const measured = rateBlock(103, 160);
  assert.equal(measured.rate, 0.6438);
  assert.ok(measured.wilson95.lower < measured.rate && measured.rate < measured.wilson95.upper);

  assert.equal(countRate(48, 20), "Basis error (48 exceeds 20)");
  assert.equal(countRate(5, 0), "Insufficient data");
  assert.equal(countRate(null, 20), "Insufficient data");
  assert.equal(countRate(5, 20), "5 of 20 (25.0%)");
  assert.equal(countText(undefined), "Unavailable");
  assert.equal(countText(0), "0");
});

test("objective suffixes map to objective kinds", () => {
  assert.equal(objectiveKind("slayBaron"), "baron");
  assert.equal(objectiveKind("slayElderDragon"), "elder");
  assert.equal(objectiveKind("slayInfernalDrake"), "dragon");
  assert.equal(objectiveKind("slaySomethingElse"), "other");
});

test("extractSeriesFacts links picks, kills, and winners to the started game", () => {
  const envelopes = [
    {
      id: "e1",
      sequenceNumber: 1,
      seriesId: "s1",
      occurredAt: "2026-01-01T10:00:00Z",
      events: [
        { id: "ev1", type: "team-picked-character", actor: { id: "10" }, target: { state: { name: "Ahri" } } },
        { id: "ev2", type: "series-started-game", actor: { stateDelta: { games: [{ id: "g1", started: true, startedAt: "2026-01-01T10:00:00Z" }] } } },
        { id: "ev3", type: "player-killed-player", actor: { id: "p1" }, target: { id: "p2" } },
        { id: "ev4", type: "team-won-game", actor: { id: "10" }, target: { state: { clock: { currentSeconds: 1800 } } } },
      ],
    },
    {
      id: "e1",
      sequenceNumber: 2,
      seriesId: "s1",
      occurredAt: "2026-01-01T10:00:01Z",
      events: [{ id: "ev5", type: "player-killed-player", actor: { id: "p1" }, target: { id: "p2" } }],
    },
  ];
  const facts = extractSeriesFacts(envelopes);
  assert.equal(facts.seriesId, "s1");
  assert.equal(facts.stats.duplicateEnvelopes, 1);
  assert.equal(facts.games.length, 1);
  const [game] = facts.games;
  assert.equal(game.gameId, "g1");
  assert.deepEqual(game.picks, [{ team: "10", champion: "Ahri" }]);
  assert.equal(game.winner, "10");
  assert.equal(game.durationSeconds, 1800);
  assert.equal(game.kills.length, 1);
  assert.equal(game.kills[0].killer, "p1");
});

test("extractSeriesFacts keeps only purchased items, ignoring other item actions", () => {
  const facts = extractSeriesFacts([
    {
      id: "ie1",
      seriesId: "s3",
      occurredAt: "2026-01-01T10:00:00Z",
      events: [
        { id: "sg", type: "series-started-game", actor: { stateDelta: { games: [{ id: "g3", started: true, startedAt: "2026-01-01T10:00:00Z" }] } } },
        { id: "i1", type: "player-purchased-item", action: "purchased", actor: { id: "p1", state: { teamId: "10" } }, target: { state: { name: "Control Ward" } } },
        { id: "i2", type: "player-purchased-item", action: "!purchased", actor: { id: "p1" }, target: { state: { name: "Control Ward" } } },
        { id: "i3", type: "player-purchased-item", action: "purchased", actor: { id: "p2" }, target: { state: {} } },
      ],
    },
  ]);
  const [game] = facts.games;
  assert.deepEqual(game.purchases, [{ player: "p1", team: "10", item: "Control Ward" }]);
});

test("itemIntel suppresses game shares below three feed games", () => {
  const items = new Map([["Control Ward", { purchases: 4, games: new Set(["g1", "g2"]) }]]);
  const small = itemIntel(items, 2);
  assert.equal(small.topItems[0].purchases, 4);
  assert.equal(small.topItems[0].gameShare, null);
  assert.equal(small.confidence, "INSUFFICIENT");

  const measured = itemIntel(items, 10);
  assert.equal(measured.topItems[0].gamesWithItem, 2);
  assert.equal(measured.topItems[0].gameShare, 0.2);
});

test("itemIntel handles an empty item pool without fabricating shares", () => {
  const empty = itemIntel(new Map(), 0);
  assert.deepEqual(empty.topItems, []);
  assert.equal(empty.distinctItems, 0);
});

test("extractSeriesFacts counts events with no active game as unassigned", () => {
  const facts = extractSeriesFacts([
    { id: "x1", seriesId: "s2", occurredAt: "2026-01-01T10:00:00Z", events: [
      { id: "k1", type: "player-killed-player", actor: { id: "p1" }, target: { id: "p2" } },
    ] },
  ]);
  assert.equal(facts.games.length, 0);
  assert.equal(facts.stats.unassignedEvents, 1);
});
