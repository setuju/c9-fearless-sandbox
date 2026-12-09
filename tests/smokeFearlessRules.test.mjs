import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySimulatorAction,
  createSimulatorSession,
  restoreSimulatorSession,
  toPublicSimulatorSession,
} from "../src/simulatorSession.mjs";

const championCatalog = Object.fromEntries([
  "Aatrox", "Ahri", "Alistar", "Aphelios", "Ashe", "Azir", "Bard", "Caitlyn", "Camille", "Dr. Mundo",
].map((name) => [name, { roles: ["TOP"], archetypes: [], threatTags: [], recommendedCoreItems: [] }]));

const previousGames = [{
  actions: [
    { type: "pick", side: "blue", champion: "Ahri" },
    { type: "pick", side: "red", champion: "Aatrox" },
  ],
}];

test("Hard Fearless locks every previous-game pick for both teams", () => {
  const session = createSimulatorSession({
    userSide: "blue",
    mode: "manual",
    fearlessMode: "hard",
    previousGames,
    championCatalog,
  });
  const view = toPublicSimulatorSession(session, championCatalog);
  const resumedView = toPublicSimulatorSession(
    restoreSimulatorSession(view.sessionId, championCatalog),
    championCatalog,
  );

  for (const side of ["blue", "red"]) {
    assert.deepEqual(view.availabilityBySide[side].Ahri, {
      available: false,
      lockReason: "fearless-hard",
    });
    assert.deepEqual(view.availabilityBySide[side].Aatrox, {
      available: false,
      lockReason: "fearless-hard",
    });
    assert.deepEqual(resumedView.availabilityBySide[side].Ahri, {
      available: false,
      lockReason: "fearless-hard",
    });
  }
});

test("Soft Fearless locks each previous-game pick only for the side that picked it", () => {
  const session = createSimulatorSession({
    userSide: "blue",
    mode: "manual",
    fearlessMode: "soft",
    previousGames,
    championCatalog,
  });
  const view = toPublicSimulatorSession(session, championCatalog);

  assert.deepEqual(view.availabilityBySide.blue.Ahri, {
    available: false,
    lockReason: "fearless-soft",
  });
  assert.deepEqual(view.availabilityBySide.red.Ahri, { available: true, lockReason: null });
  assert.deepEqual(view.availabilityBySide.red.Aatrox, {
    available: false,
    lockReason: "fearless-soft",
  });
  assert.deepEqual(view.availabilityBySide.blue.Aatrox, { available: true, lockReason: null });
});

test("current bans and picks expose their lock reason for both sides", () => {
  let session = createSimulatorSession({
    userSide: "blue",
    mode: "manual",
    fearlessMode: "hard",
    previousGames,
    championCatalog,
  });
  for (const champion of ["Alistar", "Aphelios", "Ashe", "Azir", "Caitlyn", "Camille"]) {
    const turn = session.turn;
    session = applySimulatorAction(session, {
      actionType: turn.action,
      championName: champion,
      side: turn.side,
    }, { championCatalog });
  }
  session = applySimulatorAction(session, {
    actionType: "pick",
    championName: "Bard",
    role: "TOP",
    side: "blue",
  }, { championCatalog });
  const view = toPublicSimulatorSession(session, championCatalog);

  for (const side of ["blue", "red"]) {
    assert.deepEqual(view.availabilityBySide[side].Alistar, { available: false, lockReason: "ban" });
    assert.deepEqual(view.availabilityBySide[side].Bard, { available: false, lockReason: "pick" });
  }
});