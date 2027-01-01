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

## 2026-12-06T08:22:48+07:00 — Junie · Coach intent workstream (single session)

**Prompt:** User issue excerpt: “Add to session state (in `src/simulatorSession.mjs`, extend without touching existing mode logic): `session.coachIntent`” with escort, priority-lane, and playstyle defaults; “Extend `buildPostDraftAnalysis`” with heuristic intent alignment.

**Diff summary:** Added defaulted intent to version-3 stateless session tokens with version-1/2 restoration, a partial intent endpoint, heuristic alignment/conflicts, and ordered simulator controls. Priority-lane fit is a curated role/archetype metadata proxy and is explicitly not player comfort.

**Test result:** The final `npm test` passed 123/123 and `npm run test:vercel` passed 63/63, including default, matching/mismatching escort, lane fit, playstyle, missing metadata, and token/API update cases.

**Decision:** Accepted. Intent remains `source: "heuristic"`; no player-level comfort or empirical intent claim was added.

## 2026-12-06T08:22:48+07:00 — Junie · Item-aware escort workstream (single session)

**Prompt:** User issue excerpt: “Extend `analyzeEscort(comp, opponentTeamId, enrichedFixture, fallbackEscort, championCatalog, itemCatalog)` (add the new parameter at the end — backwards compatible).”

**Diff summary:** Added separate heuristic core/counter/team item summaries for the most frequent Support pick in sufficiently sampled Mid-first and Top-first groups; positional rates and source remain unchanged.

**Test result:** The final app suite passed 123/123 and Vercel suite 63/63; escort tests cover populated and unavailable item catalogs and verify item-path rationale is not described as historical purchasing.

**Decision:** Accepted. Sparse positional samples do not produce route-specific build summaries, and an unavailable catalog is labeled explicitly.

## 2026-12-06T08:22:48+07:00 — Junie · Live preview workstream (single session)

**Prompt:** User issue excerpt: “Add a new endpoint to `src/api.mjs`” for `POST /api/simulator/preview` with `actionsRecorded`, completion state, heuristic projections, and an optional intent preview; “Call `/api/simulator/preview` after every action.”

**Diff summary:** Added `projectPartialDraft`, the preview endpoint, and the in-draft panel with refreshes after session creation, actions, and intent updates; completion hides the partial panel and leaves the existing debrief in control.

**Test result:** The final suites passed 123/123 and 63/63; local HTTP smoke completed a 20-action manual draft and returned three finite heuristic projections.

**Decision:** Accepted. Partial projections are explicitly marked heuristic and are not represented as match prediction.

## 2026-12-06T08:22:48+07:00 — Junie · Historical what-if and escort workstream (single session)

**Prompt:** User issue excerpt: “Extend `src/historyAnalysis.mjs` with a new export: `analyzeWhatIf(game, championRoles, profilesByTeam)`” and “In `public/history.js`, add `renderEscort(data)`.”

**Diff summary:** Added same-team, same-role, nearby-slot alternatives with a three-game minimum and empirical sample details; attached observed Support-route telemetry and rendered both subsections in the existing history review.

**Test result:** The final suites passed 123/123 and 63/63. A local Karmine Corp replay reconstructed 1,242 events and returned three slot-aligned alternatives plus a single-replay Support-route observation.

**Decision:** Accepted with boundaries: no alternatives are emitted without sufficient matching history, and one game's route is not called a strategic recommendation.

## 2026-12-06T08:22:48+07:00 — Junie · Regression and integration workstream (single session)

**Prompt:** User issue excerpt: “Add these tests to the existing test files (extend, do not rewrite)” for the stale `AI` label, percentage bounds, item fallback, null kill positions, unknown item names, ban-only games, and best-of-one inclusion.

**Diff summary:** Added the requested regression cases and direct UI/API contracts, retained prior assertions, and appended these five workstream notes from this single Junie session. No separate agent session, Air, WebStorm, or other IDE interaction is claimed.

**Test result:** `npm test` passed 123/123, `npm run test:vercel` passed 63/63, syntax and whitespace checks passed, and local simulator/history endpoints returned HTTP 200.

**Decision:** Accepted. No GRID dataset files, caches, or extracts were added; workflow evidence is explicitly segmented by requested workstream rather than represented as five separate agent sessions.

## 2026-12-06T17:00:00 — Junie · Timeline event enrichment (single task workstream)

**Prompt:** “Add these fields to the returned object” for `championKey` and `coachCue`, including the specified Data Dragon aliases and deterministic event-kind messages.

**Diff summary:** Added Data Dragon key normalization for player/draft champions and plain-text coaching cues for draft, combat, objective, structure, item, level, ability, and result events; existing timeline fields and shapes remain intact.

**Test result:** `node --test tests/gridHistory.test.mjs tests/historyUI.test.mjs` passed 21/21, including apostrophe aliases and the close-range kill cue.

**Decision:** Accepted. The existing feed parser, streaming path, and event normalization outputs were preserved additively.

## 2026-12-06T17:00:00 — Junie · Infographic timeline renderer (single task workstream)

**Prompt:** “Replace the entire `timeline.map(...)` block with a card-based renderer” with champion art, readable stats, item icons/placeholders, minimap markers, and a coach cue.

**Diff summary:** Added `public/history-timeline.mjs` and connected `history.js` to render semantic cards with sanitized splash keys, drawer callbacks, item-name fallbacks, null-safe stats, and a coordinate-clamped minimap; changed the timeline container to a `<div>`.

**Test result:** UI renderer tests cover card structure, art, item grids/drawer callbacks, missing data, boundaries, and large inventories; the focused combined run passed 21/21.

**Decision:** Accepted. Unknown item UUIDs are never displayed, and missing telemetry does not generate placeholder measurements.

## 2026-12-06T17:00:00 — Junie · Theme and integration verification (single task workstream)

**Prompt:** “Cloud9 Blue is the accent. `#00AEEF`” and “Minimum font size: 13px for any data the coach reads,” with tests for card styling and no raw JSON output.

**Diff summary:** Replaced the lime accent with Cloud9 Blue, removed the tiny raw timeline rules, added responsive readable card styles, and exposed the new module through local static routing.

**Test result:** `npm test` passed 141/141 and `npm run test:vercel` passed 66/66; the ephemeral local HTTP smoke returned 200 for `/history`, `/history-timeline.mjs`, and `/styles.css`.

**Decision:** Accepted. The reference was opened in the visual-alignment follow-up below; this entry records the initial card implementation before that comparison.

## 2026-12-06T18:32:00 — Junie · History infographic alignment

**Prompt:** “Visual Polish — Align History Event Cards with Reference Infographic,” preserving the `renderEventCard` API and GRID data shapes while comparing the rendered card to the supplied HTML and screenshot.

**Diff summary:** Matched the 16:9 infographic frame, layered splash treatment, gold border and telemetry panel, blue/red and role badges, player/map and item columns, item labels, minimap palette, and Cinzel/Inter/JetBrains Mono typography. Added narrowly scoped Google Fonts CSP allowances so the reference typefaces load on both local and Vercel pages.

**Test result:** Focused GRID/UI checks passed 21/21; `npm test` passed 141/141 and `npm run test:vercel` passed 66/66. Headless Chrome on CDP port 9223 verified a 1.778 card ratio, loaded splash, reference fonts, dense-item label containment, and 922 rendered timeline cards; screenshots were saved under `/tmp/junie-session-261204-105253-9f0u/` after comparing the app and canonical reference side by side. Port 4173 was unavailable, so the local app was checked on 4174.

**Decision:** Accepted. The inspected event carried 21 inventory entries versus the reference example's 18, so all entries remain visible in a compact fourth row; KDA and an HP fraction remain omitted because those fields are absent from the normalized event data.

## 2026-12-07T00:34 — Junie · Step 27 CDP verification continuation

**Prompt:** “Continue Step 27 on session-261204-105253-9f0u against http://127.0.0.1:9223”; dynamically select the history page from `/json/list`, wait for `#grid-game-select` options, choose Karmine Corp, capture `history-event-final.png`, and compare with the supplied infographic reference.

**Diff summary:** No application, stylesheet, or test changes were made. Started the local app on port 4173, selected a page target by URL, waited for 1,697 game options, and selected a Karmine Corp vs G2 Esports game; the replay produced 922 timeline cards and the inspected item card reported a 16:9 ratio. The first screenshot crop captured the profile area rather than the event card; subsequent `Runtime.evaluate` and `Page.captureScreenshot` requests timed out on both the original and a fresh page target, so the requested screenshot path is not a valid event-card capture and no completed side-by-side comparison is claimed.

**Test result:** `npm test` passed 141/141; `npm run test:vercel` passed 66/66; `node --check public/history-timeline.mjs` and `git diff --check` passed. Local `/history`, `/api/grid/status`, and `/api/grid/games` responded successfully.

**Decision:** Blocked pending a responsive CDP page target. Preserved the existing committed visual implementation and did not commit this continuation or unrelated changes.

## 2026-12-07T02:58:01+07:00 — Junie · Deterministic Step 27 verification

**Prompt:** “Resolve CDP Screenshot Timeout & Continue Visual Verification Pipeline”; add a single-command `verify:step27` flow that captures a history event card, persists a DOM snapshot, and reports the requested visual oracles with safe retry/fallback behavior.

**Diff summary:** Added `scripts/verify-step27.mjs`, an npm script, and an artifacts ignore rule. The verifier launches isolated headless Chromium with a 30-second CDP timeout, loads a real Karmine Corp–G2 replay from the local API, renders a focused real close-range event through the history client, captures the card, and saves structured DOM/oracle reports. Screenshot clipping now accounts for document scroll offsets; outputs are ignored to keep replay-derived artifacts local.

**Test result:** `npm run verify:step27` exited 0 and printed `STEP 27 PASSED`; the PNG is 363,035 bytes and the DOM snapshot is 27,921 bytes. Aspect ratio, splash, item icons, minimap marker, cue, and capture-window console checks passed; the font check is explicitly partial because Cinzel did not load within five seconds (JetBrains Mono did). `npm test` passed 141/141, `npm run test:vercel` passed 66/66, and syntax/diff checks passed.

**Decision:** Accepted. The previous screenshot hang was not reproduced in the isolated browser; the fresh browser and single-card rendering avoid the overloaded 922-card capture path. The earlier wrong crop was traced to using viewport-relative card coordinates as document-space screenshot coordinates, and corrected with the page scroll offset. Compared the saved card against the supplied infographic; remaining data-driven differences are the absent HP/KDA fields and two item-name placeholders, with no broken item images.
## 2026-12-28T11:21:00 — Junie · Intel Info documentation sync (commit 5d15a30)

**Prompt:** Sync the Markdown documentation to HEAD `5d15a30`: the `/intel` tab, `public/lol-intel.json` (44 teams, 282 players, 158 champions, 1,697 finished session-valid games, DIKW labels, `itemIntel`, `trend.games`, `seriesTrend`), and the `scripts/build-global-draft-index.ts` `team_id` and `lol` fix. Keep the Bento Grid, Chart.js, dnd-kit, and Three.js work marked pending.

**Diff summary:** Updated README.md, SCAFFOLD-README.md, docs/05, docs/06, docs/07, and docs/08 with the Intel tab, the dataset counts, the DIKW labels, the Karmine Corp alias split (53165 and 48007), the 30-second step 27 selector wait, and the current test counts. Added a pending-work note to the demo script so Intel is not presented as part of the timed walkthrough.

**Test result:** Recorded in the session verification: `npm test` 233 of 233 and `npm run test:vercel` 11 of 11, both on the current tree.

**Decision:** Accepted. Nothing was staged or committed. The historical 2026-12 entries above are kept unchanged as the record.

## 2027-01-01 — Junie · Documentation and static-page reconciliation

**Scope:** Reconciled the active README, scaffold, route/legal pages, runtime runbook, roadmap, changelog, AI-agent handoff, Story guide mirror, and current-state notes against the replay/card baseline `ee85e3e` and the preceding runtime/replay commits.

**Current contract:** Node `26.15.1+` with npm `11.21.3`; Coach-first `/replay` Highlights is the default, Full ZST and Analyst share the existing playback cursor, and desktop event cards retain the verified 16:9 ratio. Local/browser GRID processing remains licensed and non-uploading; optional `/mcp` remains click-only, read-only, cached, rate-limited, and server-keyed.

**Verification:** Node test suite `360/360`, Vercel suite `12/12`, and Step 27 raw-CDP oracle passed all criteria and printed `STEP 27 PASSED` (with the informational `DOCUMENT_READY_DEGRADED` warning). `npm audit --omit=dev --audit-level=high` found 0 vulnerabilities; full high-severity audit remains a documented 3-critical/3-moderate dev-only Vitest/Vite blocker. No protected files, secrets, raw GRID data, or unrelated worktree changes were included.
