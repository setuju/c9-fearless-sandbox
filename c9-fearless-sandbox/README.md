# C9 Coach Lab: Freeform Draft Simulator + GRID History

A freeform tournament draft simulator with a supporting GRID history training demo. The `/` page runs an independent AI draft; `/history` preserves the Karmine Corp profile and held-out Team Vitality forecast loop. The GRID history profile uses eight earlier series, never the later held-out scenario.

## Run and test

Requires Node.js 24.x. Install the parent repository's build-time tools from the repository root with `npm install`. From this directory:

```bash
npm run dev
```

Open <http://127.0.0.1:4173> for the simulator and <http://127.0.0.1:4173/history> for GRID history. The app runtime has no third-party dependencies. Run its tests with `npm test` and Vercel-handler tests with `npm run test:vercel`; run builder parser tests from the parent with `npx vitest run tests/multi-series-fixture.test.ts`.

## Freeform draft simulator

The home page is not tied to the GRID fixture. It uses a 60-champion role-mapped pool, Data Dragon square icons/loading art/splash art and item icons, and the 20-action tournament sequence (10 alternating bans and 10 picks). Choose Blue or Red; the AI automatically handles the other side. Picks can be reassigned to open roles after locking, and the board shows core, counter, and team-composition item suggestions for both teams. The keyboard-operable champion grid supports search, role filters, and a live counter-fit preview; a completed draft can be copied as Markdown.

Counter fit is an explainable draft heuristic with role-specific lane/threat/synergy/comfort weights. Qualitative soft-counter notes are curated for the 60-champion pick pool from public matchup references listed in `src/champion-roles.json`; they are not patch-specific win-rate claims or GRID-derived findings. Uncurated matchups use neutral lane scoring plus the visible threat-tag rules. Comfort is fixed at `0.5` because high-elo pick-rate data is unavailable. Item recommendations reuse the Data Dragon catalog and existing item recommender: core builds use Riot recommended items where present and otherwise labeled role/archetype heuristics, counters use item threat tags, and team suggestions use visible composition. Global patch strength, player comfort rates, historical item win rates, and player purchase patterns are unavailable and are not inferred.

## Modes

1. **Profile view:** `/api/profile` returns Karmine Corp’s role-tagged top three picks and bans, sample counts, distinct-series counts, and average sample unreliability. It returns no scenario draft actions.
2. **Forecast loop:** choose one of the held-out scenario’s two games. The coach team is derived automatically as the other team, so Karmine Corp remains the hidden opponent; version-2 stateless tokens carry the coach team and submitted calls between requests.
3. **Debrief:** after the final forecast, review every call’s action, role, archetype, replay-position agreement, total, coverage, and missing components.

The legacy live score remains 50/50 action type and character. Detailed debrief weights are action `0.25`, role `0.25`, archetype `0.35`, and slot `0.15`; unavailable components are omitted and remaining weights renormalized. The slot is visible from replay state, so it is labeled replay-position agreement, not learned predictive signal. **This is a training proxy, not match-outcome correctness.** Average shrinkage is `1 − n/(n+3)` with prior mass three; it is a descriptive sample-confidence proxy, not player-level comfort.

## Champion assets and profile context

Champion icons and loading/splash URLs come from Riot's Data Dragon CDN; the catalog/version and requested champion details are cached in server memory, and no image binaries are committed. `GET /api/champions` returns catalog assets, curated roles/archetypes, and profile-only aggregates; `GET /api/champions/:name` adds on-demand Data Dragon stats, passive, Q/W/E/R abilities, and tips. The detail panel includes Karmine Corp pick/ban counts, first-pick share, patch distribution, role distribution (multi-role champs split evenly), repeated co-pick pairs, and observed opposing-pick matchup rates from the eight earlier series. Pair summaries with fewer than two observations are omitted; matchup win rates are descriptive sample rates, not counter claims. Global patch win rates, player-level comfort, and cross-patch drift are not available from this fixture and are not computed. Riot attribution and legal links are in [`LEGAL.md`](./LEGAL.md).

During a run, the draft-state panel shows revealed side-specific pick/ban counts, role occupancy, and composition indicators. A champion is unavailable if it was banned or picked in the current game, or picked in an earlier game of the series. Session `draftState.isAvailable` is intentionally sparse to preserve the hidden-action contract: explicit `false` entries are unavailable; absent entries are available. Role occupancy marks only champions with one curated role; flex picks remain unassigned because the fixture has no lane assignment. AP/AD ratios use curated archetype tags (and a small explicit physical-assassin list), while `TANK`/`BRUISER` count as frontline and `ENGAGE` as engage; unclassified damage types are excluded from the ratio.

## Item recommendations

The **Item recommendations** panel shows five role rows for Team Vitality and Karmine Corp. `/api/items` loads the current Data Dragon item catalog and `championFull.json` once per server process; the item endpoint filters to purchasable Summoner's Rift items and exposes CDN icon URLs without committing image files. `/api/team-items?sessionId=...` returns recommendations for coach picks and only opponent picks already revealed by that session. Unpicked roles remain “Awaiting pick,” and the endpoint never returns future opponent actions.

Recommendations have three distinct sources: **core** uses Riot's recommended build when that champion's `championFull.json` has item IDs, otherwise the role/archetype item-tag heuristic; **counter** uses the curated threat-tag mapping in [`docs/09-ITEM-RECOMMENDATIONS.md`](./docs/09-ITEM-RECOMMENDATIONS.md); **team** uses visible composition tags and role assignments. The current Data Dragon `16.23.1` `championFull.json` has no recommended item IDs for any of the 71 curated champions, so each currently has an empty `recommendedCoreItems` array and `heuristicOnly: true` in `src/champion-roles.json`; the user-approved archetype fallback supplies core suggestions. The four scenario-only champions missing from the original role map were added so every draft pick can fill a role row. Item exclusions are enforced across core, counter, and team groups. Support items are restricted using Riot support/aura and support-quest tags plus explicitly identified support-only items; jungle companion items use Riot's jungle tag and are restricted to `JUNGLE`. Missing catalog IDs are omitted rather than replaced with guesses.

Item details use Data Dragon item stats, descriptions, tags, and build paths. **Item win rates and player-level purchase patterns are not available from this fixture**: it contains draft actions and profile picks only, not purchase sequences. Counter mappings are curated guidance, not match-result evidence; team synergy is an explicit composition heuristic. If the item feed is unavailable, `/api/items` returns an empty catalog with `itemCatalogAvailable: false` and the UI shows an unavailable state.

## Data and fixture boundary

The profile source is Karmine Corp, GRID team ID `53165`, from series `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724` (January 18–February 2, 2025). The held-out scenario is series `2765819` (February 16, 2025) vs Team Vitality; it never contributes to profile counts or matchup aggregates. The current derived JSON fixture is 44,250 bytes (below 500 KB), includes 80 profile draft actions, eight profile-only game summaries with pick/outcome/patch context, and two scenario games. The app-local fixture and curated role map are bundled for Vercel.

Build or validate it from this directory after installing parent build tools. `STL_DATA_DIR` defaults to `$HOME/saturumah/grid-starter`:

```bash
npm run build:fixture -- --report-only
npm run build:fixture
```

The report-only mode validates dates, sessions, game joins, sequence numbers, and role coverage; it prints reason-coded diagnostics without writing assets. The normal mode writes the canonical fixture to the parent `data/fixture-multi.json` and app-local runtime assets. It streams compressed event feeds and fails on malformed draft data. Raw GRID `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, and `grid-starter/` data are not committed. GRID data is licensed for hackathon use only; public deployment remains subject to that license.

## Vercel deployment

When importing the parent repository, set **Root Directory** to `c9-fearless-sandbox`, choose framework preset **Other** (`framework: null` in `vercel.json`), and leave the dashboard Build Command override blank/cleared. The parent repository has a separate TypeScript/Vite `build` script; running it from the wrong root fails because it expects a root `index.html`. This app is static under `public/` with serverless handlers under `api/`; do not add an unrelated root-level Vite entry point or inherit the parent build command. `vercel.json` includes `src/fixture-multi.json` and `src/champion-roles.json` in function bundles.

`vercel build --yes` and `vercel dev --listen 4174` were verified locally with Vercel CLI 66.6.0 from this app root; the build included the static page and profile runtime assets, and the dev server completed a full hidden-action run. On 2026-12-05, the connected Vercel project settings were updated through the CLI to Root Directory `c9-fearless-sandbox`, framework preset **Other**, automatic build/output settings (no custom overrides), and install command `npm install`. The initial production UI deployment for commit `4707b9b` became Ready at <https://c9-fearless-sandbox-ec0track.vercel.app>. HTTP checks returned 200 for the page and client assets, `/api/profile` returned Karmine Corp’s eight-series/80-sample summary without scenario actions, and `POST /api/sessions` returned 201 with hidden team `53165`. These checks did not exercise a real browser console.