import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const scenarioScript = await readFile(new URL("../public/scenario.js", import.meta.url), "utf8");

class TestElement {
  constructor() {
    this.children = [];
    this.disabled = false;
    this.hidden = false;
    this.listeners = new Map();
    this.textContent = "";
    this.value = "";
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  replaceChildren(...children) {
    this.children = children;
    this.value = children[0]?.value ?? "";
  }
}

function runScenarioClient(payload, options = {}) {
  const elements = new Map([
    ["#scenario-game-select", new TestElement()],
    ["#scenario-game-count", new TestElement()],
    ["#enter-scenario", new TestElement()],
    ["#scenario-error", new TestElement()],
  ]);
  const destinations = [];
  runInNewContext(scenarioScript, {
    document: {
      querySelector: (selector) => elements.get(selector),
      createElement: () => new TestElement(),
    },
    fetch: async () => ({
      ok: options.ok ?? true,
      json: async () => payload,
    }),
    window: { location: { assign: (url) => destinations.push(url) } },
    encodeURIComponent,
  });
  return { elements, destinations };
}

async function waitForLoad() {
  await new Promise((resolve) => setImmediate(resolve));
}

test("scenario lobby loads recorded games and navigates with the selected scenario ID", async () => {
  const { elements, destinations } = runScenarioClient({
    gameCount: 2,
    games: [{ number: 1, actionCount: 20 }, { number: 2, actionCount: 20 }],
  });
  await waitForLoad();

  const gameSelect = elements.get("#scenario-game-select");
  const enterButton = elements.get("#enter-scenario");
  assert.deepEqual(gameSelect.children.map(({ value }) => value), ["game_1", "game_2"]);
  assert.equal(gameSelect.disabled, false);
  assert.equal(enterButton.disabled, false);

  gameSelect.value = "game_2";
  gameSelect.listeners.get("change")();
  enterButton.listeners.get("click")();
  assert.deepEqual(destinations, ["/simulator?scenario=game_2"]);

  gameSelect.value = "invalid";
  gameSelect.listeners.get("change")();
  enterButton.listeners.get("click")();
  assert.equal(enterButton.disabled, true);
  assert.deepEqual(destinations, ["/simulator?scenario=game_2"]);
});

test("scenario lobby disables entry and reports empty or unavailable game data", async () => {
  const empty = runScenarioClient({ games: [] });
  await waitForLoad();
  assert.equal(empty.elements.get("#scenario-game-select").disabled, true);
  assert.equal(empty.elements.get("#enter-scenario").disabled, true);
  assert.match(empty.elements.get("#scenario-error").textContent, /No recorded games/);

  const unavailable = runScenarioClient({ error: "Fixture not configured." }, { ok: false });
  await waitForLoad();
  assert.equal(unavailable.elements.get("#enter-scenario").disabled, true);
  assert.match(unavailable.elements.get("#scenario-error").textContent, /Fixture not configured/);
});