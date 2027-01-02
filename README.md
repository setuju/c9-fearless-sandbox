# C9 Coach Lab

Cloud9 × JetBrains Hackathon 2026 Category 2: a local-first Fearless Draft coaching platform. C9 Coach Lab separates practice, scouting, replay evidence, and historical forecasting so a coach can move from an observed signal to a next-call decision without presenting a heuristic as a measured rate.

The shipped application is a dependency-light Node.js ESM server with vanilla HTML/JavaScript pages, Vercel handlers, deterministic Node tests, and a raw-CDP browser oracle. The replay and history paths are evidence viewers, not a match-outcome predictor.

## Run and verify

Use Node.js `26.15.1` or a later patched `26.x` release. The version is pinned by [`.nvmrc`](./.nvmrc) and constrained by `package.json`; see [`docs/10-NODE-RUNTIME-UPGRADE.md`](./docs/10-NODE-RUNTIME-UPGRADE.md) for host, CI, provider, container, restart, and rollback procedures. Local server-side GRID reconstruction also needs the `zstd` command-line tool and a licensed local GRID starter checkout.

```bash
npm run dev
```

Open <http://127.0.0.1:4173>. The app runtime has no third-party dependencies; the package manager dependencies are development/test tooling. Run `npm test` (currently 360 tests) and `npm run test:vercel` (12 tests). The optional TypeScript fixture test is `npm run test:fixture` or, from the parent workspace when applicable, `npx vitest run tests/multi-series-fixture.test.ts`.

The repository CI workflow is [`.github/workflows/ci.yml`](./.github/workflows/ci.yml). It runs on pull requests, pushes to `main`, and manual dispatch with Node `26.15.1`, `npm ci`, the 360-test and 12-test suites, whitespace validation, and a production-only high-severity audit. The full audit is retained as a continue-on-error diagnostic because the known baseline contains 3 critical and 3 moderate development-only Vitest/Vite findings; Step 27 remains a local/WSL 1 or Chromium-capable raw-CDP check rather than a hosted-browser workaround.

For the retained scaffold notes, see [`SCAFFOLD-README.md`](./SCAFFOLD-README.md). [`CHANGELOG.md`](./CHANGELOG.md) records shipped milestones, [`ROADMAP.md`](./ROADMAP.md) records demo and operations follow-ups, and [`HANDOFF.md`](./HANDOFF.md) is the takeover guide for coding agents.

For the browser gate, select the pinned Node version first in WSL 1 and keep the raw-CDP verifier's output:

```bash
source ~/.nvm/nvm.sh && nvm use 26.15.1
node -v && node -p 'process.version' && npm -v
npm test > /tmp/npm-test.log 2>&1
npm run test:vercel > /tmp/test-vercel.log 2>&1
CHROME_BIN=/usr/bin/chromium \
STEP27_REPLAY_TIMEOUT_MS=180000 \
STEP27_PROTOCOL_TIMEOUT_MS=120000 \
npm run verify:step27 > /tmp/verify-step27.log 2>&1
```

## Route map

| Route | Purpose | What to trust |
|---|---|---|
| `/` | Coaching hub and route map | Navigation only; it does not add a prediction model. |
| `/simulator` | Twenty-action freeform Fearless draft with GameMaster or Manual Draftpick | Draft, item, counter, gank, and intent projections are explicitly **Heuristic**. They do not observe a live wave, vision, gold, cooldown, or outcome. |
| `/teams` | Team-level draft, objective, player, and winner-logic cards | Use the cards' counts, denominators, and intervals as sample-bounded observations; role, comfort, and winner logic remain heuristic where labeled. |
| `/intel` | Team, Player, and Overview &amp; Lineage scouting tabs | `MEASURED`, `DERIVED`, `ADVISORY`, and `HEURISTIC` labels stay attached to each figure; small samples are not promoted to rates. |
| `/replay` | Local GRID reconstruction, browser-local upload, and synthetic sample replay | Coach mode is default. Highlights shows verdicts, domino cues, and jump markers; Full ZST exposes the complete loaded sequence with side/lane filters. Analyst-only drawers contain identifiers, thresholds, and JSON. |
| `/history` | Eight-series Karmine Corp profile and held-out Team Vitality forecast/debrief | Forecast agreement is a training proxy, not match-outcome correctness; the held-out series never contributes to profile counts. |
| `/scenario` | Recorded-game lobby that starts a hidden-action forecast | Commit to each recorded pick/ban before reveal; agreement is a training proxy, not a win prediction. |
| `/story` and `/methodology` | Evidence-bounded workflow and data-method pages | Historical snapshots are labeled as historical; synthetic chart values are not GRID measurements. |

The six project information pages (`/how-to-use`, `/license`, `/privacy`, `/terms`, `/credits`, `/contact`) describe the same route set and data boundaries. They do not require a separate client script.

### Replay reading guide

- **Choose the evidence source:** the synthetic sample is clearly labeled; a browser upload is decoded locally and remains unverified; a server-side local game is available only when the licensed `STL_DATA_DIR` dataset is configured.
- **Start with Coach:** the default Coach presentation puts the verdict, domino chain, and next actions before identifiers. Highlights jump markers, the scrubber, playback controls, and synchronized Blue/Red team cards share one cursor.
- **Open Full ZST or Analyst deliberately:** Full ZST keeps the complete loaded sequence and side/lane filters; Analyst reveals technical metadata, thresholds, telemetry, and closed JSON drawers. `Filter Events` remains a separate disclosure from the progress bar, and the desktop event card is the verified `16:9` capture surface.
- **Export with the same boundary:** the replay can download a tactical briefing as Markdown or JSON. Exports retain observed, derived, advisory, and heuristic provenance; missing wave state, TP, lane data, or objective timing remains unavailable rather than inferred.
- **Read MCP status honestly:** optional Riot enrichment is click-triggered, read-only, cached, rate-limited, and server-side. A missing Riot ID or unconfigured key is an unavailable enrichment state; it does not block local GRID parsing and never exposes `RIOT_API_KEY`.

## Freeform draft simulator

The home page is not tied to the GRID fixture. It uses a 60-champion role-mapped pool, Data Dragon square icons/loading art/splash art and item icons, and the 20-action tournament sequence (10 bans and 10 picks). Choose Blue or Red; in **GameMaster** mode the opposing scheduled actions resolve automatically. **Manual Draftpick** mode lets the coach submit each side's action in exact order. Both modes enforce champion uniqueness and one pick per role per side. Picks can be reassigned to open roles after locking, and the board shows core, counter, and team-composition item suggestions for both teams. The keyboard-operable champion grid supports search, role filters, and a live counter-fit preview; a completed draft can be copied as Markdown.

## Post-draft projections and Coach's Corner

After all 20 actions, the board shows draftpick, full-item, and gank-setup projections with their deterministic methodology, draft-specific strengths/risks, and recommendations. The draft score combines role coverage (20%), mapped frontline (15%), engage/setup (10%), AD/AP balance (15%), and role-weighted counter fit (40%); counter fit uses the existing role-specific lane, mapped threat, team-synergy, and neutral-comfort weights. Each percentage is explicitly labeled **Heuristic**: these are relative composition scores, not observed win rates, match predictions, or guarantees. The full-item score compares core-slot coverage, champion stat/tag fit, mapped enemy-threat coverage, team-synergy recommendations, and exclusive-item coherence; it does not evaluate an actual purchased build. Unmapped threat tags are excluded and surfaced. Coach's Corner includes role callouts, structured item advice, gank setup, wave/minion fundamentals, monster/objective setup, enemy-draft counterplay, and a Support escort choice between Mid-first and Top-lane plans. The escort can use historical support-position evidence only when at least five profile games match the draft; otherwise it explicitly falls back to the existing draft-only heuristic. Neither path observes the current wave, vision, health, gold, objective timer, or respawn state.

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

## Intel Info (`/intel`)

The **Intel Info** tab is a team and player scouting view built from the full local GRID LoL archive. `public/lol-intel.json` (schema version 1, extractor version 2, generated by `scripts/build-lol-intel.mjs` with `src/lolIntel.mjs`) holds 44 teams, 282 players, 158 champions, and 1,697 finished session-valid games. It also includes `itemIntel` (per-player purchased-item shares, suppressed below three feed games), per-team `trend.games`, and `seriesTrend` rows.

Every figure carries a DIKW label. **MEASURED** means counted directly from GRID events or `meta/*.csv`. **DERIVED** means arithmetic over counts, with Wilson 95% intervals where a rate is shown. **ADVISORY** means a coaching note with its sample size and caveat. **HEURISTIC** marks estimates, such as `totalGames` (picks divided by 5). Rates show their numerator and denominator, and samples under three show insufficient data. Karmine Corp appears as two GRID entities (53165 and 48007), shown as separate teams with a provenance note rather than merged.

The page is split into three sub-tabs. **Team** (the default, or `#team`) holds the team selector, the record and draft-pressure cards with their coach takeaways, and the per-game trend strip. **Player** holds the player selector and per-player detail. **Overview & Lineage** holds Coverage & Telemetry and Known Gaps, both collapsed by default. The active tab is kept in the URL hash.

Takeaway text comes from `public/intel-coach.mjs`. Each takeaway shows its sample size and a confidence tier: INSUFFICIENT under 3 games, LOW under 8, MEDIUM under 20, and HIGH otherwise. The draft-pressure takeaway is always labeled HEURISTIC because it is a proxy, not a measured rate.

The current Intel page is the measured/derived scouting surface described above. A larger Bento redesign, motion choreography, Chart.js charts, dnd-kit interactions, Three.js background, and optional logo or bio enrichment are not part of the shipped contract and must not be presented as implemented.

## Local GRID game reconstruction (`/replay`)

The Replay page includes an optional **Historical game reconstruction** panel backed by `STL_DATA_DIR/meta/games.csv`, `STL_DATA_DIR/lol/series.csv`, `STL_DATA_DIR/meta/rosters.csv`, and the selected `STL_DATA_DIR/lol/events_<series_id>_grid.jsonl.zst` feed. `STL_DATA_DIR` can point at the local starter checkout; if unset, the app checks `$HOME/saturumah/grid-starter`. The UI lists finished LoL games with `session_valid=true` by default. An explicit toggle includes invalid or unfinished sessions for timeline inspection, but those games never receive verified win/loss attribution.

`GET /api/grid/status`, `GET /api/grid/games`, and `GET /api/grid/games/:gameId` are local-data APIs. Decompression uses `zstd -dc` as a child process and parses one JSONL line at a time with a line-size safety cap; only the selected-game timeline and current game snapshot are retained. The timeline normalizes draft picks/bans, item purchase/sale/acquisition events, levels, combat/kills (and assists when supplied), player position/economy snapshots, objectives, structures, respawns, and game-end events, ordered by GRID sequence number and event order. Roster metadata has no lane column: role is inferred only when the curated champion map yields exactly one role; flex or unmapped champions remain unassigned.

For eligible completed games, the history review also applies explicit event rules for early deaths without a nearby trade, uncontested objectives, unsupported turret-plate losses, and low-confidence minute-25 inventory gaps. Every flagged mistake has a matching remediation; absent position data is reported as a skipped rule. Win-cause rules cite observed kill, objective, inventory, and role-mapped gank evidence, with raw gank evidence retained when the display count is capped. These are evidence-based review cues, not causal proof. Inventory-derived item-spike cues are low confidence because a final inventory does not establish purchase timing or completed-item status at minute 25.

The local empirical index joins `meta/games.csv` with active picks from `meta/rosters.csv`, excluding `session_valid=false`, unfinished, and winnerless/mismatched rows from denominators. Composition comparisons can use the full eligible roster sample; full-inventory comparisons are limited to games with captured inventory in the enriched profile fixture or the selected replay. The gank metric is explicitly a share of observed kill events matching a role-and-distance proxy—failed gank attempts are not in the event sample, so it is not a gank success probability. Results carry `source: "empirical"`, sample sizes, and an insufficient-sample `null` when fewer than five observations qualify. Draft percentages on `/` remain `source: "heuristic"`; they are not converted into empirical win rates by merely loading the local fixture. Unknown champions remain unmapped and are recorded in a `fallbackLog` rather than assigned invented roles.

**Observed telemetry** (event type, timestamps, state values, result metadata) is shown separately from **heuristic coaching** (possible mistakes, cause hypotheses, and remediation). Event-specific cues adapt to available early/mid/late clock snapshots, net-worth differences, purchases, combat, objective/structure slays, and respawn state; when objective timers, lane data, or live state are absent, the page says so rather than inferring them. A verified `winner_team_id` is accepted only when the game is finished, `session_valid=true`, and the winner is one of that game's teams. Event advantages are review leads, not proof of cause; an absence in the feed is not treated as proof that an action did not occur. Local GRID files are not uploaded or bundled; Vercel reports the replay feature unavailable unless its runtime has an explicitly configured local dataset. Raw GRID data remains hackathon-licensed and must not be committed.

## Data and fixture boundary

The profile source is Karmine Corp, GRID team ID `53165`, from series `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724` (January 18–February 2, 2025). The held-out scenario is series `2765819` (February 16, 2025) vs Team Vitality; it never contributes to profile counts or matchup aggregates. The regenerated derived JSON fixture is 238,140 bytes (below 500 KB), includes 80 profile draft actions, and enriches its profile games with role-mapped picks, kills/positions, inventory, objectives, and sampled position tracks; it retains the two-game held-out scenario unchanged. The app-local fixture and curated role map are bundled for Vercel.

Build or validate it from this directory after installing parent build tools. `STL_DATA_DIR` defaults to `$HOME/saturumah/grid-starter`:

```bash
npm run build:fixture -- --report-only
npm run build:fixture
```

The report-only mode validates dates, sessions, game joins, sequence numbers, and role coverage; it prints reason-coded diagnostics without writing assets. The normal mode writes the canonical fixture to the parent `data/fixture-multi.json` and app-local runtime assets. It streams compressed event feeds and fails on malformed draft data. Raw GRID `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, and `grid-starter/` data are not committed. GRID data is licensed for hackathon use only; public deployment remains subject to that license.

## Riot MCP boundary

The optional `/mcp` endpoint is a server-side, read-only Riot lookup bridge. The browser only requests enrichment after a user clicks an enrichment control; the server keeps `RIOT_API_KEY` out of the client, caches permitted responses, applies the existing rate limits, and forwards `Retry-After` behavior. No documentation or export should include the key, request headers, or raw secret values. GRID parsing and replay review do not depend on Riot enrichment: no Riot ID is an honest unavailable state, not an instruction to guess one.

## Vercel deployment

When importing the parent repository, set **Root Directory** to `c9-fearless-sandbox`, choose framework preset **Other** (`framework: null` in `vercel.json`), and leave the dashboard Build Command override blank/cleared. The parent repository has a separate TypeScript/Vite `build` script; running it from the wrong root fails because it expects a root `index.html`. This app is static under `public/` with serverless handlers under `api/`; do not add an unrelated root-level Vite entry point or inherit the parent build command. `vercel.json` includes `src/fixture-multi.json` and `src/champion-roles.json` in function bundles.

`vercel build --yes` and `vercel dev --listen 4174` were verified locally with Vercel CLI 66.6.0 from this app root; the build included the static page and profile runtime assets, and the dev server completed a full hidden-action run. Use `c9-fearless-sandbox` as the Vercel Root Directory, framework preset **Other**, and no inherited parent Vite build command. `vercel.json` contains rewrites/headers and bundles the derived runtime assets; it does not pin a separate Node patch, so verify the provider's actual function runtime after deployment. The existing production URL is <https://c9-fearless-sandbox-ec0track.vercel.app>.

## Security and audit note

- `npm audit --omit=dev --audit-level=high` reports **0 vulnerabilities** in the production dependency tree.
- Full `npm audit --audit-level=high` currently exits non-zero with **3 critical and 3 moderate** findings in the development-only `vitest@2.1.9` / Vite tree. No forced dependency upgrade or waiver is hidden in this documentation pass; treat the result as a release blocker until the tooling is upgraded and retested or an owner records a time-boxed exception.
- Raw GRID `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, credentials, and `RIOT_API_KEY` are never committed, bundled, uploaded, or pasted into issues.