# C9 × JetBrains Hackathon 2026 — Coach Stress-Test Sandbox

This repository contains the strategy, fixture builder, and Node/Vercel demo for a **Category 2** coaching tool submission to the [Cloud9 × JetBrains: Sky's The Limit Hackathon 2026](https://cloud9.devpost.com/). The coach forecasts a hidden historical draft action, sees the recorded action only after committing, and reviews a bounded training-proxy debrief.

## Quick start

Requires Node.js 20 or newer. The GRID starter checkout is expected at `$HOME/saturumah/grid-starter`; set `STL_DATA_DIR` if it is elsewhere. Install the parent repository's build-time tools and generate the small derived fixture:

```bash
npm install
export STL_DATA_DIR="$HOME/saturumah/grid-starter"
cd c9-fearless-sandbox
npm run build:fixture -- --report-only
npm run build:fixture
npm test
npm run test:vercel
npm run dev
```

Open <http://127.0.0.1:4173>. The report-only build validates the selected feeds and prints reason-coded diagnostics without writing assets. The normal build writes `data/fixture-multi.json` at the repository root and runtime copies under `c9-fearless-sandbox/src/`.

## Pages

- `/` — **Freeform draft simulator** (main product). Data Dragon visuals, real 20-step tournament draft, AI opponent, lane-specific counter-pick engine, item recommendations for both teams.
- `/history` — **GRID history** (supporting). Karmine Corp profile from 8 prior series, forecast loop against the held-out Team Vitality scenario, detailed debrief with 4-component scoring.
- `/intel` — **Intel Info** (team and player scouting). Built from the full local GRID LoL archive via `public/lol-intel.json` (44 teams, 282 players, 158 champions, 1,697 finished session-valid games), with DIKW labels (MEASURED, DERIVED, ADVISORY, HEURISTIC), item intel, per-game trend strips, and series trends. The Bento redesign, Chart.js, dnd-kit, and Three.js work is pending.

The simulator is not tied to the GRID fixture. The history page demonstrates the same coaching engine on real data. The Intel Info dataset is a generated, measured-and-derived artifact; it is not a live feed.

## Demo data and limits

- **Profile:** Karmine Corp, GRID team ID `53165`, from `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724` (January 18–February 2, 2025).
- **Held-out scenario:** Karmine Corp vs Team Vitality, series `2765819` (February 16, 2025). Its two games are not used in the profile aggregates.
- The current derived fixture is 29,407 bytes, below the 500 KB limit. It contains 80 Karmine Corp profile actions and only the draft actions required for the held-out scenario; it does not contain raw event timelines.
- The Profile Card reports role-tagged top picks/bans, sample/series counts, and average sample unreliability `1 − n/(n+3)` using a three-observation prior. This is a descriptive confidence proxy, not player-level comfort.
- The live legacy score still reports 50/50 action-type and character agreement. The final debrief also reports role, archetype, replay-position agreement, coverage, and missing components; the slot is visible from replay state and is not an independent opponent signal. **This is a training proxy, not match-outcome correctness.**

GRID starter data is licensed for hackathon use only. Do not commit the starter checkout or raw `.zst`, `.jsonl`, `.parquet`, `.sqlite`, or `.duckdb` files. The checked-in JSON is a small derived fixture; public deployment remains subject to the source-data license.

## Tests and deployment

- From `c9-fearless-sandbox/`: `npm test` (270 pass, 0 fail) and `npm run test:vercel` (12 pass, 0 fail).
- Browser check: `CHROME_BIN=/usr/bin/chromium npm run verify:step27`. The game selector wait is 30 seconds by default, set by `STEP27_SELECT_TIMEOUT_MS`, and the run must print `STEP 27 PASSED`. The Cinzel font timeout is a known accepted partial.
- From the repository root: `npx vitest run tests/multi-series-fixture.test.ts`.
- For Vercel, use `c9-fearless-sandbox` as the **Root Directory**, framework preset **Other** (`framework: null` in `vercel.json`), and clear any inherited build-command override such as `npm run build` or the parent Vite command. The app uses `public/index.html` and its `api/` functions; do not add a root-level Vite `index.html` workaround.
- `vercel build --yes` and `vercel dev` were verified locally with Vercel CLI 66.6.0 from the app root. On 2026-12-05, the connected Vercel project was updated to Root Directory `c9-fearless-sandbox`, framework preset **Other**, automatic build/output settings (no custom overrides), and install command `npm install`. The initial production UI deployment for commit `4707b9b` became Ready at <https://c9-fearless-sandbox-ec0track.vercel.app>; HTTP smoke checks verified the page/assets, profile-only response, and session response with hidden team `53165`. This checks served assets and endpoints, not browser-console behavior; see the app README for details.

## Documentation index

| File | Description |
|---|---|
| `docs/00-MASTER-PLAN.md` | Overall strategy and data rules |
| `docs/01-STRESS-TEST-SANDBOX.md` | Primary coach-training direction |
| `docs/02-NARRATIVE-COMPILER.md` | Fallback: causal rule mining |
| `docs/03-AR-TACTICAL-OVERLAY.md` | Category 1 AR stretch direction |
| `docs/04-ALT-PLAYER-STATE-VULNERABILITY.md` | Low-effort fallback module |
| `docs/05-DIRECTION-DECISION.md` | Direction and MVP technical spec |
| `docs/06-DEMO-SCRIPT.md` | Timed two-page product walkthrough |
| `docs/07-DEVPOST-SUBMISSION.md` | Submission description and methodology |
| `docs/08-AI-WORKFLOW-STORY.md` | Evidence-bounded Junie workflow story |
| `docs/09-ITEM-RECOMMENDATIONS.md` | Item recommendation sources and curated threat-tag mapping |

## JetBrains and AI evidence

Junie was used for planning, implementation, tests, and documentation in this work. No Air, WebStorm, Rider, or IntelliJ usage is claimed for this implementation; verify any additional IDE or Air evidence before including it in a submission.

## License

The repository is MIT-licensed; see `LICENSE`. GRID-derived demo data remains subject to the hackathon-only data license above.
