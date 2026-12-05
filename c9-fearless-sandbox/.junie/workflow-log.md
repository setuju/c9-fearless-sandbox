# Junie workflow evidence

These five entries record the five implementation workstreams requested in the single user task for this Junie session. They are not separate agent sessions; no parallel agent, Air, WebStorm, or other IDE interaction was used in this work.

## 2026-12-06T03:00:00 — Junie · Enriched GRID fixture

**Prompt:** “Extend each `profile.games[i]` to also carry: `kills`, `finalInventory`, `objectives`, and `positionTracks`. `winner_team_id` must come from `meta/games.csv`, not from GRID events — cross-check with `profile.games[i].winnerTeamId` and fail loudly if mismatch.”

**Diff summary:** Extended the streaming builder to record position-sampled combat, objective events, mapped roster picks, and item-inventory deltas; the CSV winner remains authoritative and is checked against final GRID team state. Regenerated the compact derived fixture at 238,140 bytes; raw GRID feeds stayed outside the repository.

**Test result:** `STL_DATA_DIR=$HOME/saturumah/grid-starter npm run build:fixture` completed with 22 reason-coded diagnostics; `node --test tests/enrichedFixture.test.mjs` passed 2/2.

**Decision:** Accepted. Kept only derived profile-game fields and left the held-out scenario shape unchanged.

## 2026-12-06T03:00:00 — Junie · Empirical win-rate index

**Prompt:** “`src/empiricalWinRates.mjs` (new) — `loadEmpiricalIndex(dataDir)`, `draftCompositionWinRate(index, picks, championRoles)`, `fullItemWinRate(index, finalInventory, championRoles)`, `gankSuccessRate(index, kills, picks)`.”

**Diff summary:** Added a cached `meta/games.csv` index with eligibility counters, role-safe champion fallback logging, empirical composition/inventory/gank rates, and a null result below five samples. Missing local data and missing champion-role maps fail closed with explicit source/reason fields.

**Test result:** `node --test tests/empiricalWinRates.test.mjs` passed 5/5 after adding punctuation normalization coverage.

**Decision:** Accepted. Used the CSV winner field for outcomes and never filled insufficient samples with heuristic values.

## 2026-12-06T03:00:00 — Junie · History mistake analysis

**Prompt:** “`src/historyAnalysis.mjs` (new) — `analyzeGame(game, championRoles)`, `analyzeSeries(profile, championRoles)`” with event-based early-death, objective, turret-plate, item-inventory, and win-cause rules.

**Diff summary:** Added deterministic event-rule analysis, matched remediation strings, position-data skip diagnostics, validity-gated win causes, duplicate-kill deduplication, and capped gank display with uncapped raw evidence.

**Test result:** `node --test tests/historyAnalysis.test.mjs` passed 5/5; no-position, invalid-outcome, inventory-confidence, duplicate-kill, and evidence-cap cases are covered.

**Decision:** Accepted with explicit low confidence for final-inventory proxies; no purchase timing or completed-item status is claimed when it is absent.

## 2026-12-06T03:00:00 — Junie · Support escort analysis

**Prompt:** “Add a sibling module `src/escortAnalysis.mjs`” that compares first support-roam destination in historical draft matches and “if `sampleSize < 5`, `sampleSize === 0`, or `positionTracks` empty for all games with this comp → return `source: "heuristic"` and delegate to the existing `gameplayEscort` from `draftAnalytics.mjs`.”

**Diff summary:** Added role-aware team matching and first-mid/first-top route classification for the first eight minutes, with win rates and sample counts only when the overall sample reaches five. Wired the result into the existing Coach's Corner while preserving its fallback guidance and structured item recommendations.

**Test result:** `node --test tests/escortAnalysis.test.mjs` passed 3/3; the six-game case returned MidFirst with 3/4 versus 1/2 observed rates.

**Decision:** Accepted. Kept small-sample recommendations heuristic and delegated them to the draft-only plan.

## 2026-12-06T03:00:00 — Junie · API and UI integration

**Prompt:** “`public/history.html`: add exactly one new section after `#play-view`”; “`public/history.js`: add `renderMistakeAnalysis(data)` and `renderWinCauses(data)`; call them from `renderDebrief()`”; “`public/simulator.js`: add `Empirical` / `Heuristic` label next to each of the three post-draft percentages.”

**Diff summary:** Added the hidden replay-analysis panel, safe text-only renderers, simulator provenance and escort labels, structured item advice, source-tagged empirical rates in replay responses, and documentation for the evidence boundary. The unchanged post-draft formula is labeled Heuristic because it does not calculate from `winner_team_id`.

**Test result:** `node --test tests/gridHistory.test.mjs tests/historyAnalysis.test.mjs tests/escortAnalysis.test.mjs tests/empiricalWinRates.test.mjs tests/simulatorUI.test.mjs` passed 15/15; `node --test tests/gridHistory.test.mjs tests/simulatorSession.test.mjs` passed 12/12.

**Decision:** Revised the source-label mapping to preserve data honesty: loading an enriched fixture alone does not make the unchanged draft projection empirical.

**Final verification:** `npm test` passed 88/88, `npm run test:vercel` passed 51/51, and the parent fixture suite passed 7/7. Local API checks and a headless Chromium replay check also passed without console exceptions.