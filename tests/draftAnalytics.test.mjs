import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPostDraftAnalysis } from "../src/draftAnalytics.mjs";
import { DRAFT_SEQUENCE, ROLES } from "../src/draftEngine.mjs";

const championCatalog = Object.fromEntries(["blue", "red"].flatMap((side) => ROLES.map((role) => {
  const name = `${side}-${role}`;
  return [name, {
    roles: [role],
    archetypes: role === "JUNGLE" || role === "SUPPORT" ? ["ENGAGE"] : ["SCALING"],
    damageType: role === "MID" ? "AP" : "AD",
    attackStyle: "FRONTLINE",
    threatTags: [],
    recommendedCoreItems: [],
  }];
})));

function completedDraft() {
  const actions = DRAFT_SEQUENCE.map((step) => ({
    step: step.step,
    side: step.side,
    type: step.action,
    champion: step.action === "pick" ? `${step.side}-${step.role}` : `ban-${step.step}`,
    role: step.action === "pick" ? step.role : null,
  }));
  return { finished: true, mode: "manual", userSide: "blue", actions };
}

test("empty item catalog preserves finite post-draft analysis with an explicit limitation", () => {
  const analysis = buildPostDraftAnalysis(completedDraft(), championCatalog, {});
  assert.equal(analysis.finished, true);
  assert.equal(Number.isFinite(analysis.fullItemWinPct), true);
  assert.equal(analysis.dataLimitations.itemCatalogAvailable, false);
  assert.ok(analysis.limitations.some((note) => /item catalog is unavailable/i.test(note)));
});