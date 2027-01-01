---
sessionId: session-261204-105253-9f0u
---

# Requirements

### Goal
Maintain the multi-series Coach Stress-Test Sandbox and freeform draft simulator while adding a manual draft mode, deterministic post-draft analysis and Coach's Corner, and a local GRID-backed historical match reconstruction workflow. Keep the profile holdout boundary, stateless Vercel behavior, dataset licensing boundary, and evidence-vs-heuristic distinction intact.

### Dataset selection and acceptance criteria
- Profile opponent: Karmine Corp, GRID team ID `53165`.
- Use these eight chronological profile series from `lol/series.csv`: `2759614` (2025-01-18), `2759883` (2025-01-19), `2760297` (2025-01-20), `2748706` (2025-01-25), `2748710` (2025-01-26), `2748715` (2025-01-27), `2748721` (2025-02-01), and `2748724` (2025-02-02).
- Hold out series `2765819` (2025-02-16, Karmine Corp vs Team Vitality). It contains the same team, is later than every profile series, and must not contribute to any profile aggregate.
- The derived fixture must be under 500 KB; no `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, or `grid-starter/` data is committed. Profile card lists top three role-tagged Karmine Corp picks and bans per role, series/sample counts, and average sample-reliability shrinkage. The eight selected series have been checked against the curated role map and yield at least three distinct role-tagged champions per pick/ban role.
- Preserve the current two-component `scoreForecast()` API and add the detailed score to each attempt. Show detailed total, components, coverage, and missing-component names, with the exact disclaimer: “This is a training proxy, not match-outcome correctness.”
- Retain the current hidden-action contract across stateless Vercel requests; profile responses must not expose scenario draft actions before a forecast.
- Keep all claims about GRID, AI/JetBrains tools, and deployment bounded to what was actually inspected, tested, and used. Keep unrelated/pre-existing Git changes out of commits; push only after explicit approval and successful verification.
- Resolve the supplied Vercel build failure: the log invokes a TypeScript/Vite `npm run build` in a root with no root `index.html`, while this app’s page is `c9-fearless-sandbox/public/index.html`. Target the existing documented Vercel Root Directory `c9-fearless-sandbox`, framework preset `Other`/`null`, and no inherited Vite build-command override; do not fabricate an unrelated root `index.html`.

# Technical Design

### Current implementation and references
- The app is the Node/Vercel project `c9-fearless-sandbox/`: `src/data.mjs` normalizes a fixture, `src/session.mjs` runs stateless forecasts and currently computes the legacy 50/50 action-type/character score, `src/scoring.mjs` implements weighted action/role/archetype/slot scoring with coverage renormalization, and `src/api.mjs` routes local API requests.
- Vercel entry points `api/games.mjs`, `api/sessions.mjs`, and `api/forecast.mjs` share `src/vercel-function.mjs`; `vercel.json` currently bundles `src/fixture.json`. Keep local and serverless behavior aligned when adding the profile endpoint and runtime data.
- The current `src/data.mjs` expects two team objects with IDs; the requested multi-fixture contract uses `scenario.teams` as two team-ID strings. Extend normalization compatibly so the existing `src/fixture.json` and tests remain valid.
- `public/index.html` contains the data notice, setup/game selection, play board, reveal card, and legacy score card; `public/app.js` owns fetch/render/forecast flow, and `public/styles.css` owns layout. `tests/app.test.mjs`, `tests/scoring.test.mjs`, and `tests/vercel.test.mjs` use Node’s built-in test runner. Existing tests must be extended, not deleted or rewritten to remove passing coverage.
- The parent repository has GRID tools/dependencies in `package.json` (`fzstd`, `tsx`, TypeScript, Vitest), the curated `data/champion-roles.json`, and the requested `scripts/` location. Its `README.md` is separate from the app’s README. Keep generated deployment runtime assets inside the app root because Vercel cannot rely on files outside its configured Root Directory.
- The current app README already specifies `c9-fearless-sandbox` as Vercel Root Directory. The reported Vite `index.html` error is a root/command mismatch, not a missing entry point in the app’s `public/` layout.

### Fixture contract and extraction
- Add `scripts/build-multi-series-fixture.ts` at the parent repository root. Read `STL_DATA_DIR/lol/series.csv` to validate the selected team, IDs, and dates; use `STL_DATA_DIR/meta/games.csv` to map `series_id`, `game_id`, `game_number`, both team IDs/names, and each team’s blue/red side.
- Stream each `lol/events_{seriesId}_grid.jsonl.zst` with `fzstd`’s incremental decompressor and a UTF-8/JSONL line buffer. Do not read/decompress the complete event feed into memory for the builder. Parse each envelope’s `events`; only accept `team-picked-character` and `team-banned-character`. Map actor `actor.state.id`/`actor.state.side`, action type from the event type, and champion from `target.state.name`; take the authoritative slot/type/drafter/target from matching `seriesStateDelta.games[].draftActions[]` (`sequenceNumber`, `type`, `drafter.id`, `draftable.name`) and join its game ID to `meta/games.csv`. If GRID IDs do not match, resolve only through the final `includesFullState: true` `seriesState`, requiring one session, matching game counts, and unique sequence numbers before mapping to `game_number`; record reason-coded fallback/skip diagnostics. Reject incomplete/mismatched draft records rather than silently dropping a series.
- Profile actions contain only actions by team `53165`, with `seriesId`, `gameNumber`, `slot`, `side`, `type`, `character`, and mapped role/archetype when known. Scenario games contain every team’s ordered draft actions in the shape already consumed by sessions (`number`, `id`, and `actions` with `slot`, `type`, `drafterId`, `character`). Preserve the requested top-level contract:

```json
{
  "profile": {
    "teamId": "53165",
    "teamName": "Karmine Corp",
    "seriesIds": ["2759614", "2759883", "2760297", "2748706", "2748710", "2748715", "2748721", "2748724"],
    "draftActions": []
  },
  "scenario": {
    "seriesId": "2765819",
    "teams": ["53165", "<Team Vitality ID>"],
    "games": []
  },
  "metadata": {
    "builtAt": "<ISO timestamp>",
    "profileSeriesCount": 8,
    "scenarioExcluded": true
  }
}
```

- Write canonical output to parent `data/fixture-multi.json`; also generate/copy the checked-in runtime fixture and role map under `c9-fearless-sandbox/src/` so Vercel functions do not import files outside their root. Update Vercel `includeFiles` for those runtime JSON assets. The fixture builder must assert that the holdout is absent from `profile.seriesIds`, every profile date precedes the holdout, both series sets are valid, and output remains below 500 KB. If any feed fails to decompress or parse, stop with the exact series ID/path and error; never skip it.

### Scoring, profile aggregation, and UI/API flow
- Load the app-local champion-role map once when `src/data.mjs` loads the multi-series dataset; pass it to session scoring. In `src/session.mjs`, retain and return the existing `scoreForecast()` record and add `attempt.detailed = scoreForecastDetailed(actual, forecast, championRoles)`. Keep stateless token reconstruction compatible so earlier forecasts are re-scored consistently; the profile team must remain the hidden opponent and token version 2 stores `coachTeamId` rather than a user-selected side.
- Preserve `src/scoring.mjs` weights and missing-data renormalization. The debrief exposes component values (`action`, `role`, `archetype`, `slot`), detailed total, coverage, and missing names. The current replay exposes its slot; label it as replay-position agreement rather than learned predictive signal, and keep the sample/missing-data limitations visible.
- Aggregate profile picks and bans by role from the eight profile series using `data/champion-roles.json`; order ties deterministically. Define the user-selected average comfort shrinkage as average sample unreliability across observed champion-role profile counts: `1 − n/(n+3)` (three-observation prior mass); show it as a descriptive profile confidence proxy, not a scoring component or player-level comfort claim.
- Add a profile-only `GET /api/profile` response. Implement it for both local `src/api.mjs`/`src/server.mjs` and Vercel `api/profile.mjs`/`src/vercel-function.mjs`; return the profile and derived summaries only, never scenario actions. Keep API handling patterns and response headers consistent with existing routes.
- Add the Profile Card near the top of `public/index.html`, update the existing sample-mode notice, and add an initially hidden final Debrief Panel with a forecast-by-forecast table and disclaimer. In `public/app.js`, fetch and render the profile on load, update the panel after each response, and reveal the complete debrief only when the scenario finishes. Extend `public/styles.css` for responsive table/card layouts and empty/error/loading states.

### Build and delivery boundaries
- Keep the app’s runtime zero-dependency and its existing Node serverless structure. Add a `build:fixture` script in `c9-fearless-sandbox/package.json` that invokes the parent TypeScript builder from the documented checkout; keep `fzstd`/`tsx` as build-time parent dependencies, not runtime dependencies.
- Keep the Vercel Root Directory at `c9-fearless-sandbox`, clear a dashboard build override that launches the parent Vite command, retain `framework: null`, and ensure the Vercel function bundle includes app-local fixture and role JSON. Document the required dashboard setting and local verification; no unrelated Vite files or root-level HTML workaround.
- Update both root and app README as applicable with multi-series limits, fixture build command, profile/forecast/debrief modes, selected/held-out series, output size/license boundary, Vercel root/build settings, and honest AI/JetBrains evidence. After implementation, write `docs/06-DEMO-SCRIPT.md`, `docs/07-DEVPOST-SUBMISSION.md`, and `docs/08-AI-WORKFLOW-STORY.md`; attribute only actual accepted AI-assisted changes, rejected ideas, and JetBrains tools that were genuinely used. Record the prompt/approval or session evidence in the plan/session log without claiming Air/WebStorm use unless confirmed.

### Risks and mitigations
- GRID event feeds are sizable and schema irregularities can invalidate IDs or action ordering: stream files, validate required fields/game joins, fail fast with exact errors, and never fall through to a partial profile.
- Role mapping may be absent for some champions: retain component-level `null`, report coverage/missing, and verify profile role summaries meet the minimum data test.
- Vercel’s configured root may still differ from the checked-in README: validate the deployment settings and local `vercel dev`; do not resolve a Vite root mismatch by moving files or broadening runtime dependencies without evidence.
- The existing slot is visible from replay state, so slot agreement is not an independent opponent-tendency measure; label it explicitly and do not claim the composite score predicts match results.
- The local GRID dataset cannot be bundled into Vercel: historical feed browsing/reconstruction must be local and opt-in via `STL_DATA_DIR`; serverless requests must return a clear unavailable response when no local dataset is configured.
- Event snapshots are partial and sessions may be invalid/incomplete: merge deltas without deleting omitted state, and never represent `session_valid=false` or unfinished games as verified match outcomes.
- Draft win percentages and strategic guidance are heuristic projections, not observed win rates. Return their methodology/limitations with results and keep actual event telemetry visibly separate.

# Testing

### Validation approach and key scenarios
- Keep all existing tests passing and add at least four focused multi-series/profile tests. Test the fixture’s exact profile IDs and team, all dates preceding the holdout, holdout exclusion, scenario team/game/action ordering, profile top-three pick/ban coverage for each role, and deterministic top-three tie-breaking.
- Add parser-level coverage for an event with `actor.state.side`, `target.state.name`, `seriesStateDelta` game/action sequence, and matching `meta/games.csv` row. Include malformed/missing actor, target, or game ID cases; builder reports the series/path and fails rather than skipping.
- Extend `tests/app.test.mjs` to preserve the legacy two-component score, check the attempt’s detailed components/coverage/missing, exercise absent champion-role data and renormalization, and verify multi-series data normalization does not break the existing single-series fixture.
- Add/extend `tests/profile.test.mjs`, `tests/debrief.test.mjs`, and `tests/vercel.test.mjs`: profile response contains no scenario actions and is excluded from holdout; run at least three forecasts and assert detailed coverage is in `[0,1]`, missing names are a subset of `role`, `archetype`, `slot`, and final debrief reflects every attempt. Verify `/api/profile` works through local and Vercel handlers.
- Run the fixture builder against `$HOME/saturumah/grid-starter`, inspect the first 400 output characters, verify output is under 500 KB and the holdout is absent from profile IDs. Then run `npm test` and `npm run test:vercel` from the app root, start `npm run dev`, and smoke-check profile card, hidden forecast/reveal, completed debrief, and browser console.
- Validate `vercel build`/`vercel dev` using the app Root Directory and no parent Vite build override; confirm the static page and API assets bundle. Check final staged paths and file extensions before each requested commit; do not include raw GRID feeds, credentials, or unrelated existing changes.

# Delivery Steps

### ✓ Step 1: Build and verify the multi-series fixture
`data/fixture-multi.json` and its app-local runtime copy contain eight prior Karmine Corp series plus a disjoint held-out scenario, within the size limit.

- Add `scripts/build-multi-series-fixture.ts` to validate `lol/series.csv`, join games through `meta/games.csv`, stream `fzstd` feeds, extract/map draft actions, aggregate role summaries, and fail loudly on feed/schema errors.
- Use profile IDs `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, `2748724`; hold out later series `2765819`.
- Emit the requested JSON contract to parent `data/fixture-multi.json` and Vercel-local runtime copies under `c9-fearless-sandbox/src/`; assert exclusion, chronological ordering, minimum role coverage, and `<500 KB` output.
- First run a no-write extraction report using `$HOME/saturumah/grid-starter` and show its reason-coded skip/fallback summary; only then write the fixture, print its requested leading output sample, and commit only derived fixtures/builder/plan artifacts (never raw feeds).

### ✓ Step 2: Wire detailed scoring into sessions
`submitForecast()` retains legacy scores and includes the normalized four-component result, coverage, and missing-component list on every attempt.

- Load the app-local champion-role map once in `src/data.mjs`, preserve compatibility with the current fixture, and pass the map through `createSession()`/`restoreSession()`.
- Add `scoreForecastDetailed()` to each attempt without changing `scoreForecast()`’s public shape or the stateless session token contract.
- Extend `tests/app.test.mjs` for legacy scoring, detailed scoring, missing role data, and renormalization; run the app suite and commit the scoring/data/session slice.

### ✓ Step 3: Add profile and debrief experience
The Profile Card renders the opponent’s multi-series role profile, and the completed run reveals a full forecast debrief without exposing scenario actions early.

- Add profile aggregation output and `GET /api/profile` to local API handling and Vercel `api/profile.mjs`; return only profile fields and derived summaries.
- Add/update the top Profile Card, profile-mode notice, final detailed debrief table, exact training-proxy disclaimer, and responsive styles in `public/index.html`, `public/app.js`, and `public/styles.css`.
- Verify the card loads from the endpoint, forecasts still hide upcoming actions, and the debrief lists every completed attempt; commit API/UI assets.

### ✓ Step 4: Add multi-series and deployment regression coverage
The test suite covers profile isolation, role coverage, detailed attempts, and the Vercel profile route while retaining the existing passing tests.

- Add `tests/profile.test.mjs` and `tests/debrief.test.mjs`, extend Vercel/local route checks, and cover at least four builder/profile/loading contracts including malformed event failure.
- Add the app `build:fixture` command and extend `vercel.json` to bundle app-local fixture and champion-role assets.
- Run `npm test`, `npm run test:vercel`, local HTTP smoke checks, and Vercel build/dev checks with the app as Root Directory; commit these test/config changes only after they pass.

### ✓ Step 5: Document and correct Vercel deployment settings
>The READMEs document multi-series operation and Vercel no longer invokes a Vite build from a directory without an HTML entry point.

- Update root/app README files with selected series, fixture build command, the profile/forecast/debrief modes, data/license boundaries, and verification instructions.
- Record Vercel Root Directory `c9-fearless-sandbox`, `framework: null`/Other, and the need to clear an inherited `tsc && vite build` command; preserve the app’s existing public assets and serverless functions.
- Commit only relevant documentation/configuration and the approved plan artifact; retain unrelated user changes and restricted datasets outside commits.

### ✓ Step 6: Prepare truthful hackathon submission materials
>The demo script, Devpost draft, and AI-workflow story describe the implemented app and verifiable work without inventing tool usage or outcomes.

- Write `docs/06-DEMO-SCRIPT.md` as a 2:50 five-segment walkthrough: hidden scenario, three forecasts, detailed score, held-out exclusion, and JetBrains evidence.
- Write `docs/07-DEVPOST-SUBMISSION.md` with the project description, methodology/coverage explanation, actual JetBrains tools used, and a YouTube-link placeholder.
- Write `docs/08-AI-WORKFLOW-STORY.md` with at least three accepted concrete diffs, rejected ideas and reasons, and a reference to the multi-series plan/session evidence; claim Air/WebStorm/IntelliJ only if actually used.
- Before submission writing, remove the coach-side selector and derive the coach team as the non-profile team; reject explicit selection of the profiled opponent, update the stateless token to version 2, and test that the hidden side always matches the profile.
- Run documentation/path checks and commit the submission documents; push the implementation commits only after approval and verified tests.

### ✓ Step 7: Verify live deployment and refine evidence/UI
The configured Vercel project has a verified production deployment; the AI-workflow story and optional UI polish remain bounded by repository evidence.

- Confirm the linked Vercel Git repository, project root, framework/build settings, deployment status, and the profile/session/static-page behavior. Do not deploy from a mismatched root or create a different project to work around dashboard configuration.
- Add the requested interaction/evidence table to `docs/08-AI-WORKFLOW-STORY.md`, but include only verifiable changes. Do not claim Wilson-interval work, Air parallel sessions, or commit session JSON that is not present.
- Apply optional visual clarity to the current profile/debrief only: role-coded pick bars, weighted component visualization with unavailable portions muted, a lowest-agreement callout, and a Karmine Corp header marker.
- Run app, Vercel-handler, syntax, and local smoke checks; commit verified changes. Mark deployment blocked if required dashboard settings or an active production deployment are unavailable.

#### Execution evidence

- The approved profile-opponent correction was recorded in the user follow-up: derive the coach as the other scenario team, remove manual side selection, and persist `coachTeamId` in version-2 stateless tokens. The final implementation commit is `2b4c26a`.
- The GRID game-ID fallback was user-approved: use the final `includesFullState: true` `seriesState` with single-session, game-count, and unique-sequence gates; reason-code every skip. The report-only build logged 22 diagnostic skips (18 feed-boundary markers, three delta-ID metadata misses resolved via sequence, and one stale action superseded by final state) with no final draft action dropped.
- This plan's frontmatter session ID (`session-261204-105253-9f0u`) and the related commits record Junie's actual planning, implementation, and test work. Vercel CLI 66.6.0 build/dev was run locally. No Air, WebStorm, Rider, or IntelliJ use is evidenced or claimed.
- Follow-up deployment: Vercel project settings were updated to Root Directory `c9-fearless-sandbox`, framework Other, automatic build/output settings, and install command `npm install`. UI commit `4707b9b` and documentation commit `427db3a` both produced Ready production deployments; the stable alias returned HTTP 200 for the page and client assets, `/api/profile` returned Karmine Corp's eight-series/80-sample summary without scenario actions, and `POST /api/sessions` returned HTTP 201 with `hiddenTeamId: "53165"`.
- The UI follow-up added role-colored relative sample bars, weighted component bars with missing components muted, a lowest-agreement callout, and a Karmine Corp initials placeholder. `npm test` passed 23 tests and `npm run test:vercel` passed 2 tests after the changes. No real-browser console check was performed; no `.junie/sessions/*.json` files were available to commit, so none were fabricated.

### ✓ Step 8: Add cached Data Dragon catalog and champion profile endpoint
The app exposes Data Dragon champion image assets and profile pick/ban/series counts through cached `/api/champions` handlers.

- Normalize champion names and resolve the documented aliases; cache catalog and version in module memory and expose a refresh function for tests.
- Merge catalog assets with role/archetype data and counts derived only from the eight profile series; do not expose scenario-derived counts or make global-meta claims.
- Add local and Vercel-compatible catalog route handling without adding runtime dependencies or binary assets.

### ✓ Step 9: Simplify champion displays and add the compact detail panel
Profile picks/bans and forecast/history rows use Data Dragon CDN icons, and clicking a profile champion opens an accessible compact details panel.

- Replace plain-text role lists with responsive icon chips and replace profile series text with compact stats and a collapsible ID list.
- Add a right-side accessible details panel with roles, archetypes, profile counts, and the specified opponent-context notes; keep missing-data placeholders graceful.
- Add 32px icons and neutral fallbacks to forecast/history entries, with static CDN URLs only.

### ✓ Step 10: Add regression tests, Riot attribution, and verify
The existing suite remains intact, with focused coverage for catalog resolution, profile counts, endpoint behavior, and the revised UI.

- Add champion catalog/API tests and extend relevant existing tests; stub Data Dragon network responses for repeatable offline verification.
- Add `LEGAL.md` and document CDN assets, profile-only meta context, and unavailable global metrics in the app README.
- Run app and Vercel suites, syntax and diff checks, and smoke-test the local endpoint and page; do not claim a browser interaction check unless actually performed.

### ✓ Step 11: Commit and push the verified feature
Commit only the requested app, test, legal, README, and plan changes, then push after verification.

- Check the staged path list and ensure no image binaries or Data Dragon archives are included.
- Use a descriptive commit with the Junie co-author trailer and push the approved branch.

### ✓ Step 12: Add full champion details and draft-state awareness
Champion details are enriched from cached Data Dragon data and profile-only fixture aggregates; the current draft communicates availability and team composition without exposing future actions.

- Extend the cached catalog with on-demand champion detail (stats, passive, abilities, tips) and add a name-filtered `GET /api/champions/:name` route, preserving local and Vercel behavior.
- Extend the fixture builder/runtime fixture with compact per-game profile pick, side, patch, and winner metadata sourced from `meta/games.csv`; keep it restricted to the eight prior series and under the existing size bound. Derive pick/ban counts, first-pick share, role distribution, same-team synergy, and opposing-pick matchup rates from these profile games only; unavailable metrics must be `null`/empty and described as unavailable, never inferred.
- Add `src/draftState.mjs` for current/prior-game Fearless availability, remaining pick/ban counts, unambiguous role occupancy, and composition indicators; expose only current-game state through the public session payload. Leave flex champions unassigned without lane data. Keep `isAvailable` sparse (explicit `false` entries for known unavailable champions; absent means available) to avoid serializing names from unrevealed actions.
- Expand the accessible champion drawer and add an icon-backed searchable forecast picker with unavailable champions disabled; preserve keyboard search and graceful catalog/missing-asset behavior.
- Add focused tests for detail caching/routes, profile isolation and aggregate calculations, draft-state transitions/composition, and local/Vercel session integration; keep existing tests intact and run both suites plus syntax and local smoke checks.

### ✓ Step 13: Add the freeform tournament draft simulator
The `/` landing page is a fixture-independent draft simulator with Data Dragon visuals, a legal 20-action tournament sequence, an AI counter-pick opponent, and role-based item suggestions; `/history` preserves the GRID training experience.

- Move the existing history assets to `public/history.html` and `public/history.js`; serve them at `/history` while serving new `public/simulator.html` and `public/simulator.js` at `/`. Add navigation on both pages and Vercel rewrites for the two documents.
- Add `src/draftEngine.mjs`, `src/simulatorSession.mjs`, and `src/counterEngine.mjs`; implement validated picks/bans, suggested-but-editable roles, automatic AI turns, candidate scoring, item recommendations, and markdown export.
- Reuse cached champion/item catalogs and the existing item recommender. Add curated counter metadata only for the limited pick-grid roster; uncurated champions use neutral lane-counter scoring and source-limited item notes.
- Add simulator champion/session/action/items APIs and keep local and Vercel behavior aligned. Add focused tests for the draft sequence, counter scoring, session validation/completion, and Vercel routes without removing prior tests.
- Run app and Vercel suites, syntax and diff checks, and local HTTP/API smoke checks; commit the simulator, page split, tests, configuration, and this plan update only after verification, then push the verified commit.

### ✓ Step 14: Prevent champion-role data regression
The fixture builder uses the simulator's runtime champion-role map as its source and refuses to overwrite it if required simulator metadata is missing.

- Sync parent `data/champion-roles.json` byte-for-byte with `c9-fearless-sandbox/src/champion-roles.json`.
- Update `scripts/build-multi-series-fixture.ts` to read the app-local source and validate at least 50 non-empty `threatTags` arrays and 40 non-empty `laneOpponentSoftCounters` arrays before writing the runtime role map.
- Add the requested regression test for these schema thresholds and pin the app Node engine to `26.15.1+` on the `26.x` line.
- Run focused builder tests, app tests, Vercel tests, JSON/syntax checks, and diff checks; do not commit or push unless explicitly approved.

### ✓ Step 15: Correct deployment packaging and references
The Vercel ignore list preserves JetBrains evidence, root npm commands delegate to the app/build tools correctly, and the five requested documentation files use the deployed URL.

- Set `.vercelignore` to exclude only tests, the app module file, and the root server shim; retain `.idea/`, `.junie/`, and README files in the deployment artifact.
- Replace broken root Vite/index-builder scripts with wrappers for the app server/tests and fixture builder, plus the parent fixture test command.
- Find and update stale deployed URL references in the root/app READMEs and submission documents.
- Verify paths, script JSON, URL search results, and relevant tests; do not commit or push unless explicitly approved.

### ✓ Step 16: Align submission materials with the two-page product
The demo, Devpost draft, AI-workflow evidence, and root README describe the freeform simulator at `/` as the primary product and GRID history at `/history` as supporting evidence.

- Rewrite the demo walkthrough for the simulator and history page, preserving claims to implemented behavior and the live deployment URL.
- Describe both product surfaces in the Devpost draft and add the verified simulator interaction/evidence row to the AI-workflow story.
- Add the two-page overview after Quick start in the root README; review and validate only these documentation changes without committing unrelated work.

### ✓ Step 17: Lock the added feature contracts and verify GRID input shape
The new work has an explicit local/serverless boundary and uses verified metadata/event fields before any code changes.

- Inspect the current simulator session/API/UI contracts, actual `meta/games.csv`/`lol/series.csv` columns, and representative GRID event envelopes from the configured local dataset.
- Specify manual mode state transitions without changing the existing 20-step sequence, distinguish `GameMaster` from manual actions, and determine whether any token versioning is needed.
- Specify reconstruction filters (`finished`, `session_valid`), event-to-game joins, bounded-memory decompression, and the explicit unavailable behavior outside local GRID mode.
- Add focused acceptance tests to the plan; do not copy GRID data into the repository or alter existing fixture/session behavior.

### ✓ Step 18: Add GameMaster/manual draft modes and post-draft analysis
The simulator supports automatic `GameMaster` turns or manual control of both sides, then displays bounded deterministic coaching projections only after 20 actions.

- Extend simulator sessions/tokens/APIs with a validated mode; manual actions follow `DRAFT_SEQUENCE` one at a time, while `GameMaster` retains automatic scheduled turns and is named consistently in new UI/API responses.
- Derive draft, full-item, and ganking percentages deterministically from the draft and available catalogs; include methodology, limitations, and non-empty strengths, risks, and execution guidance, never claiming ground-truth win rates.
- Add regression tests for both modes, sequence/duplicate/role validation, incomplete drafts, and deterministic bounded complete-draft outputs.

### ✓ Step 19: Add Coach's Corner and local GRID game reconstruction
Coaches receive draft-specific guidance, and the history page can reconstruct eligible games from the user's local GRID dataset without shipping that data.

- Add support-roam/escort guidance comparing Mid-first and Top-lane plans, plus draft-specific item/gank, minion/wave, monster/objective, and enemy-draft counterplay notes with explicit heuristic labels.
- Build an opt-in local GRID repository that indexes metadata only, streams the selected `.jsonl.zst` feed, merges partial state safely, and returns ordered per-game draft/economy/combat/objective/structure/result timeline events.
- Filter invalid/incomplete games from verified-win analysis and show win/loss causes, improvements, evidence-backed mistakes, and remediation; preserve the existing profile forecast/debrief flow and hide unsupported fields.
- Keep Vercel behavior explicit when `STL_DATA_DIR` is absent; add no raw feed, extract, cache, or database files to Git.

### ✓ Step 20: Integrate, verify and document the expanded coaching workflow
The simulator and history page remain compatible with current endpoints, tests, and deployment packaging, with evidence boundaries visible in UI and docs.

- Add API/UI integration tests for mode behavior, all post-draft guide sections, GRID validity flags, event ordering, delta merging, and telemetry-vs-heuristic labels.
- Run all existing and new app/Vercel tests, syntax/diff checks, bounded-memory feed checks against `$HOME/saturumah/grid-starter`, and local endpoint/UI smoke checks.
- Update app documentation for local GRID configuration, licensing/data exclusions, model limitations, and serverless behavior; do not commit, push, or deploy unless explicitly approved.

### ✓ Step 21: Add coach intent and intent-alignment scoring
The coach can state escort, lane, and playstyle preferences, and the completed draft reports a deterministic heuristic alignment score without changing existing session modes.

- Extend simulator sessions compatibly with defaulted `coachIntent`; allow partial intent updates through a dedicated endpoint.
- Extend post-draft analysis with bounded, heuristic-only intent alignment, actionable conflicts, and safe handling of missing roles or partial intent.
- Add the intent controls, completed-draft alignment view, and focused unit/API tests; preserve existing analytics and mode behavior.

### ✓ Step 22: Make escort guidance item-aware
Empirical positional escort findings include separately labeled heuristic item-path context, with graceful unavailability when the item catalog is missing.

- Extend `analyzeEscort` compatibly to compare support item recommendations for matched Mid-first and Top-first samples.
- Append item-path rationale only when catalog data is usable; do not infer item win rates or alter the positional empirical result.
- Add regression tests for populated and unavailable item catalogs.

### ✓ Step 23: Add live partial-draft feedback
The draft page updates a clearly heuristic partial projection after each action and defers the complete analysis to the existing finish state.

- Export a partial-draft helper without changing `buildPostDraftAnalysis`; add the preview route with malformed/missing token handling.
- Add the live projection panel and refresh it after each action; hide it when the draft completes.
- Test empty, partial, complete, intent-bearing, missing-session, and malformed-token cases.

### ✓ Step 24: Add historical what-if and escort views
History reviews can compare actual picks with profile-supported same-role alternatives and display the existing escort analysis where available.

- Add `analyzeWhatIf` with minimum sample and missing-role safeguards, and render its results inside the existing mistake panel.
- Export and invoke `renderEscort` from the history review flow without changing historical outcome claims.
- Add data-level and frontend integration tests for what-if and escort rendering.

### ✓ Step 25: Close the specified regression-test gaps
The added feature contracts and seven baseline edge cases have explicit automated coverage while retaining existing assertions.

- Add the specified GameMaster naming, bounded projections, item fallback, null-position, missing-item-name, incomplete-draft, and best-of-one tests.
- Re-run focused suites after each test group and retain the current 91-test baseline.

### ✓ Step 26: Verify, document evidence, and deliver
All app and Vercel tests pass, required UI/API contracts are checked, and new workflow evidence is appended without overstating tool use.

- Append truthful entries to `.junie/workflow-log.md`; do not overwrite existing history or fabricate agent interactions.
- Run app/Vercel and focused suites, syntax/diff checks, local endpoint/UI smoke checks, and GRID boundary checks as applicable.
- Stage explicit paths only, inspect staged names for prohibited GRID data, and commit the requested feature slices only after verification; do not push unless separately approved.

### ✓ Step 27: Align history event cards with infographic reference
The event-card layout and styling are compared against the supplied infographic, with remaining limitations recorded honestly.

- Inspect the reference and current `public/history-timeline.mjs`/`public/styles.css`; adapt the event card layout without changing the renderer API or GRID event data contracts.
- Preserve readable labels, safe missing-data handling, and the Cloud9 Blue/hextech-gold palette; add focused UI regression coverage while keeping the 141-test baseline green.
- Run app and Vercel tests, syntax/diff checks, local HTTP verification, and browser screenshot comparison where the reference and supported browser tool are available; append a truthful `.junie/workflow-log.md` note.
- Commit only the verified visual changes and evidence-log entry with the requested message; do not include unrelated changes.

### Status note (commit `5d15a30`)
The steps above describe the MVP simulator and history work. Later commits added the `/intel` Intel Info tab (`public/intel.html`, `public/intel.js`), the `public/lol-intel.json` dataset (44 teams, 282 players, 158 champions, 1,697 finished session-valid games, DIKW labels, `itemIntel`, `trend.games`, `seriesTrend`), and the `scripts/build-global-draft-index.ts` team-name fix (`team_id` column, `lol` filter). Current gates: `npm test` 233 pass, `npm run test:vercel` 11 pass, `verify:step27` passes with a 30-second selector wait. The Sky's The Limit Bento Grid redesign, motion choreography, Chart.js, dnd-kit, and Three.js work is pending and is not part of the delivered steps.

### Current reconciliation (2027-01-01, baseline `ee85e3e`)
The completed plan above is historical. The shipped app now also includes `/teams`, Coach-first `/replay` Highlights plus Full ZST with a shared playback cursor, the declarative slider, and the desktop 16:9 event-card fix. The current contract is Node `26.15.1+`, `npm test` 360 pass, `npm run test:vercel` 12 pass, and the timeout-configured raw-CDP oracle; the larger Bento/Chart.js/dnd-kit/Three.js redesign remains unimplemented. Raw GRID files remain local/licensed, and `/mcp` remains click-only, read-only, cached, rate-limited, and server-keyed.