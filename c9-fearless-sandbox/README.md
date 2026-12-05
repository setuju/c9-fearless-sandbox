# Coach Stress-Test Sandbox

A multi-series draft-training demo. The profile uses eight earlier Karmine Corp series; a later Karmine Corp vs Team Vitality series is held out as the scenario. The app reveals each hidden historical action only after the coach submits a forecast.

## Run and test

Requires Node.js 20 or newer. Install the parent repository's build-time tools from the repository root with `npm install`. From this directory:

```bash
npm run dev
```

Open <http://127.0.0.1:4173>. The app runtime has no third-party dependencies. Run its tests with `npm test` and Vercel-handler tests with `npm run test:vercel`; run builder parser tests from the parent with `npx vitest run tests/multi-series-fixture.test.ts`.

## Modes

1. **Profile view:** `/api/profile` returns Karmine Corp’s role-tagged top three picks and bans, sample counts, distinct-series counts, and average sample unreliability. It returns no scenario draft actions.
2. **Forecast loop:** choose one of the held-out scenario’s two games. The coach team is derived automatically as the other team, so Karmine Corp remains the hidden opponent; version-2 stateless tokens carry the coach team and submitted calls between requests.
3. **Debrief:** after the final forecast, review every call’s action, role, archetype, replay-position agreement, total, coverage, and missing components.

The legacy live score remains 50/50 action type and character. Detailed debrief weights are action `0.25`, role `0.25`, archetype `0.35`, and slot `0.15`; unavailable components are omitted and remaining weights renormalized. The slot is visible from replay state, so it is labeled replay-position agreement, not learned predictive signal. **This is a training proxy, not match-outcome correctness.** Average shrinkage is `1 − n/(n+3)` with prior mass three; it is a descriptive sample-confidence proxy, not player-level comfort.

## Champion assets and profile context

Champion icons and loading/splash image URLs come from Riot's Data Dragon CDN; the app caches the current version and champion catalog in server memory and commits no image binaries. The profile chips and detail drawer show curated roles/archetypes and counts from Karmine Corp's eight prior profile series only. Those counts describe this small fixture, not global meta. Global patch win rates, player-level comfort, and cross-patch drift are not available from this fixture and are not computed. Riot attribution and legal links are in [`LEGAL.md`](./LEGAL.md).

## Data and fixture boundary

The profile source is Karmine Corp, GRID team ID `53165`, from series `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724` (January 18–February 2, 2025). The held-out scenario is series `2765819` (February 16, 2025) vs Team Vitality; it never contributes to profile counts. The current derived JSON fixture is 29,407 bytes (below 500 KB), includes 80 profile draft actions and two scenario games, and is copied into `src/` with the curated role map for Vercel bundling.

Build or validate it from this directory after installing parent build tools. `STL_DATA_DIR` defaults to `$HOME/saturumah/grid-starter`:

```bash
npm run build:fixture -- --report-only
npm run build:fixture
```

The report-only mode validates dates, sessions, game joins, sequence numbers, and role coverage; it prints reason-coded diagnostics without writing assets. The normal mode writes the canonical fixture to the parent `data/fixture-multi.json` and app-local runtime assets. It streams compressed event feeds and fails on malformed draft data. Raw GRID `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, and `grid-starter/` data are not committed. GRID data is licensed for hackathon use only; public deployment remains subject to that license.

## Vercel deployment

When importing the parent repository, set **Root Directory** to `c9-fearless-sandbox`, choose framework preset **Other** (`framework: null` in `vercel.json`), and leave the dashboard Build Command override blank/cleared. The parent repository has a separate TypeScript/Vite `build` script; running it from the wrong root fails because it expects a root `index.html`. This app is static under `public/` with serverless handlers under `api/`; do not add an unrelated root-level Vite entry point or inherit the parent build command. `vercel.json` includes `src/fixture-multi.json` and `src/champion-roles.json` in function bundles.

`vercel build --yes` and `vercel dev --listen 4174` were verified locally with Vercel CLI 66.6.0 from this app root; the build included the static page and profile runtime assets, and the dev server completed a full hidden-action run. On 2026-12-05, the connected Vercel project settings were updated through the CLI to Root Directory `c9-fearless-sandbox`, framework preset **Other**, automatic build/output settings (no custom overrides), and install command `npm install`. The initial production UI deployment for commit `4707b9b` became Ready at <https://c9-fearless-sandbox.vercel.app>. HTTP checks returned 200 for the page and client assets, `/api/profile` returned Karmine Corp’s eight-series/80-sample summary without scenario actions, and `POST /api/sessions` returned 201 with hidden team `53165`. These checks did not exercise a real browser console.