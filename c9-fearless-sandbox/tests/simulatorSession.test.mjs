import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySimulatorAction,
  createSimulatorSession,
  restoreSimulatorSession,
} from "../src/simulatorSession.mjs";
import { DRAFT_SEQUENCE } from "../src/draftEngine.mjs";

const championCatalog = Object.fromEntries([
  ["Aatrox", ["TOP"]], ["Ahri", ["MID"]], ["Alistar", ["SUPPORT"]], ["Aphelios", ["BOT"]],
  ["Ashe", ["BOT"]], ["Azir", ["MID"]], ["Bard", ["SUPPORT"]], ["Braum", ["SUPPORT"]],
  ["Caitlyn", ["BOT"]], ["Camille", ["TOP"]], ["Dr. Mundo", ["TOP", "JUNGLE"]],
  ["Ezreal", ["BOT"]], ["Fiora", ["TOP"]], ["Galio", ["MID", "SUPPORT"]], ["Gnar", ["TOP"]],
  ["Gwen", ["TOP"]], ["Hecarim", ["JUNGLE"]], ["Jax", ["TOP"]], ["Jhin", ["BOT"]],
  ["Jinx", ["BOT"]], ["Kalista", ["BOT"]], ["Kindred", ["JUNGLE"]], ["LeBlanc", ["MID"]],
  ["Lee Sin", ["JUNGLE"]], ["Leona", ["SUPPORT"]], ["Lillia", ["JUNGLE"]], ["Lulu", ["SUPPORT"]],
  ["Malphite", ["TOP"]], ["Maokai", ["JUNGLE", "SUPPORT"]], ["Milio", ["SUPPORT"]],
  ["Nami", ["SUPPORT"]], ["Nautilus", ["SUPPORT"]], ["Nidalee", ["JUNGLE"]],
  ["Nocturne", ["JUNGLE"]], ["Orianna", ["MID"]], ["Ornn", ["TOP"]], ["Poppy", ["TOP", "JUNGLE"]],
  ["Rakan", ["SUPPORT"]], ["Rell", ["SUPPORT"]], ["Renata Glasc", ["SUPPORT"]],
  ["Renekton", ["TOP"]], ["Ryze", ["MID"]], ["Sejuani", ["JUNGLE"]], ["Sivir", ["BOT"]],
  ["Skarner", ["JUNGLE"]], ["Smolder", ["BOT"]], ["Sylas", ["MID", "TOP"]],
  ["Syndra", ["MID"]], ["Taliyah", ["MID"]], ["Thresh", ["SUPPORT"]], ["Tristana", ["BOT"]],
  ["Varus", ["BOT"]], ["Viego", ["JUNGLE"]], ["Vi", ["JUNGLE"]], ["Viktor", ["MID"]],
  ["Xayah", ["BOT"]], ["Xin Zhao", ["JUNGLE"]], ["Yone", ["MID", "TOP"]], ["Zeri", ["BOT"]],
  ["Zyra", ["SUPPORT", "MID"]],
].map(([name, roles]) => [name, { roles, archetypes: [], threatTags: [], damageType: "AD", attackStyle: "AUTO_ATTACK", recommendedCoreItems: [] }]));

function nextAction(session, championName) {
  const step = session.turn;
  assert.ok(step);
  return {
    actionType: step.action,
    championName,
    ...(step.action === "pick" ? { role: step.role } : {}),
  };
}

test("user action advances the draft and automatically resolves the AI response", () => {
  const session = createSimulatorSession({ userSide: "blue", championCatalog });
  assert.equal(session.cursor, 0);
  const updated = applySimulatorAction(session, nextAction(session, "Ahri"), { championCatalog });
  assert.equal(updated.cursor, 2);
  assert.equal(updated.actions[0].champion, "Ahri");
  assert.equal(updated.actions[1].side, "red");
  assert.equal(updated.actions[1].type, "ban");
});

test("AI responses follow the prescribed sequence during the opening six user actions", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  for (let userActions = 0; userActions < 6; userActions += 1) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  assert.equal(session.actions.length, 13);
  assert.deepEqual(session.actions.map((action) => [action.step, action.side, action.type]),
    DRAFT_SEQUENCE.slice(0, 13).map(({ step, side, action }) => [step, side, action]));
  assert.equal(session.actions.filter((action) => action.side === "blue").length, 6);
});

test("a banned champion cannot be picked and the rejection leaves the session unchanged", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  session = applySimulatorAction(session, nextAction(session, "Ahri"), { championCatalog });
  while (session.cursor < 6) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  const before = session.cursor;
  assert.throws(
    () => applySimulatorAction(session, { actionType: "pick", championName: "Ahri", role: "TOP" }, { championCatalog }),
    /unavailable/,
  );
  assert.equal(session.cursor, before);
});

test("the user can swap role assignments between locked picks", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  for (let bans = 0; bans < 3; bans += 1) {
    const championName = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    session = applySimulatorAction(session, nextAction(session, championName), { championCatalog });
  }
  const availableNames = () => Object.keys(championCatalog).filter((name) => (
    !session.actions.some((action) => action.champion === name)
  ));
  const topPick = availableNames().find((name) => championCatalog[name].roles.includes("TOP"));
  session = applySimulatorAction(session, { ...nextAction(session, topPick), role: "TOP" }, { championCatalog });
  const botPick = availableNames().find((name) => championCatalog[name].roles.includes("BOT"));
  session = applySimulatorAction(session, { ...nextAction(session, botPick), role: "BOT" }, { championCatalog });
  session = applySimulatorAction(session, { actionType: "role", championName: topPick, role: "BOT" }, { championCatalog });
  assert.equal(session.actions.find((action) => action.champion === topPick).role, "BOT");
  assert.equal(session.actions.find((action) => action.champion === botPick).role, "TOP");
});

test("a complete draft finishes after exactly twenty sequence actions and survives token restoration", () => {
  let session = createSimulatorSession({ userSide: "blue", championCatalog });
  while (!session.finished) {
    const candidate = Object.keys(championCatalog).find((name) => (
      !session.actions.some((action) => action.champion === name)
    ));
    assert.ok(candidate, "test roster should contain enough unique champions");
    session = applySimulatorAction(session, nextAction(session, candidate), { championCatalog });
  }
  assert.equal(session.cursor, 20);
  const restored = restoreSimulatorSession(session.sessionId, championCatalog);
  assert.equal(restored.finished, true);
  assert.equal(restored.actions.length, 20);
});