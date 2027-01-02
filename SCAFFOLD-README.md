# C9 × JetBrains Hackathon 2026 — Scaffold Notes

This file preserves the original scaffold entry point for the **Category 2** submission. The current operational overview, route guide, verification contract, and security boundaries live in [`README.md`](./README.md); the detailed runtime runbook is [`docs/10-NODE-RUNTIME-UPGRADE.md`](./docs/10-NODE-RUNTIME-UPGRADE.md). See [`CHANGELOG.md`](./CHANGELOG.md), [`ROADMAP.md`](./ROADMAP.md), and [`HANDOFF.md`](./HANDOFF.md) for the maintained project record, follow-ups, and agent handoff.

## Quick start

Requires Node.js `26.15.1` or a later patched `26.x` release. The GRID starter checkout is expected at `$HOME/saturumah/grid-starter`; set `STL_DATA_DIR` if it is elsewhere. Raw GRID data stays outside this repository.

```bash
cd c9-fearless-sandbox
npm ci
export STL_DATA_DIR="$HOME/saturumah/grid-starter"
npm run build:fixture -- --report-only
npm run build:fixture
npm test
npm run test:vercel
npm run dev
```

Open <http://127.0.0.1:4173>. The report-only build validates the selected feeds and prints reason-coded diagnostics without writing assets. The normal build writes the canonical derived fixture and app-local runtime assets; it never copies raw `.zst` feeds into the repository.

## Pages

- `/` and `/simulator` — **Freeform draft simulator**. Data Dragon visuals, a 20-action tournament draft, GameMaster or Manual Draftpick, lane-specific counter-pick guidance, and item recommendations for both teams.
- `/teams` — **Team Intelligence**. Sample-bounded team, player, objective, and winner-logic cards with explicit empirical/heuristic boundaries.
- `/intel` — **Intel Info**. A local derived scouting dataset with 44 teams, 282 players, 158 champions, and 1,697 finished session-valid games, split into Team, Player, and Overview & Lineage tabs.
- `/replay` — **GRID Replay**. Browser-local upload, local server reconstruction, synthetic sample, Coach-first Highlights, Full ZST timeline mode, one shared playback cursor, synchronized Blue/Red review cards, Analyst drawers, separated filters/scrubber, and Markdown/JSON exports.
- `/history` and `/scenario` — **Historical practice**. The eight-series Karmine Corp profile and held-out Team Vitality forecast loop use recorded draft actions as a training proxy.

The simulator is not tied to the GRID fixture. The history/scenario flow demonstrates the coaching engine on a held-out recorded draft. The Intel Info dataset is a generated, measured-and-derived artifact; it is not a live feed.

## Demo data and limits

- **Profile:** Karmine Corp, GRID team ID `53165`, from `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724` (January 18–February 2, 2025).
- **Held-out scenario:** Karmine Corp vs Team Vitality, series `2765819` (February 16, 2025). Its two games are not used in the profile aggregates.
- The current derived fixture is below the 500 KB limit and contains 80 Karmine Corp profile actions plus enriched profile fields; it does not contain raw event timelines.
- The Profile Card reports role-tagged top picks/bans, sample/series counts, and average sample unreliability `1 − n/(n+3)` using a three-observation prior. This is a descriptive confidence proxy, not player-level comfort.
- The live legacy score still reports 50/50 action-type and character agreement. The final debrief also reports role, archetype, replay-position agreement, coverage, and missing components; the slot is visible from replay state and is not an independent opponent signal. **This is a training proxy, not match-outcome correctness.**

GRID starter data is licensed for hackathon use only. Do not commit the starter checkout or raw `.zst`, `.jsonl`, `.parquet`, `.sqlite`, or `.duckdb` files. The checked-in JSON is a small derived fixture; public deployment remains subject to the source-data license.

## Tests and deployment

- From this directory, select Node `26.15.1` with nvm when needed, then run `npm test` (360 pass, 0 fail) and `npm run test:vercel` (12 pass, 0 fail).
- GitHub Actions uses [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) from this repository root for pull requests, pushes to `main`, and manual dispatch. It pins Node `26.15.1`, installs with `npm ci`, runs the two suites and production-only audit, and records the known full dev-audit findings without failing the job.
- Browser check: `CHROME_BIN=/usr/bin/chromium STEP27_REPLAY_TIMEOUT_MS=180000 STEP27_PROTOCOL_TIMEOUT_MS=120000 npm run verify:step27`. The run must print `STEP 27 PASSED`; on WSL 1, keep a first external Chromium/CDP timeout and retry at most once.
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
| `CHANGELOG.md` | Shipped repository milestones |
| `ROADMAP.md` | Jury demo, deployment, and technical-debt checklist |
| `HANDOFF.md` | AI-agent takeover and protected-boundary guide |

## JetBrains and AI evidence

Junie was used for planning, implementation, tests, and documentation in this work. No Air, WebStorm, Rider, or IntelliJ usage is claimed for this implementation; verify any additional IDE or Air evidence before including it in a submission.

## License

The repository is MIT-licensed; see `LICENSE`. GRID-derived demo data remains subject to the hackathon-only data license above.
