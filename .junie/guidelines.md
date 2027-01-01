# Project Context: C9 Fearless Sandbox (Cloud9 x JetBrains Hackathon 2026 - Category 2 LoL)

## Current repository contract (2027-01-01)
- Runtime: Node.js `26.15.1` or a later patched `26.x` release; select `.nvmrc` explicitly in WSL 1 and verify `process.version`.
- Verification: `npm test` currently reports 360 pass, `npm run test:vercel` reports 12 pass, and the raw-CDP Step 27 oracle must print `STEP 27 PASSED`.
- Active route split: `/simulator`, `/teams`, `/intel`, `/replay`, `/history`, and `/scenario`; `/replay` defaults to Coach Highlights and shares playback state with Full ZST and Analyst presentation.
- Data boundary: local/browser GRID handling stays local and licensed; optional `/mcp` is click-only, read-only, cached, rate-limited, and keeps `RIOT_API_KEY` server-side.

## Core Architecture
- Runtime: Node.js ESM (`.mjs`), TypeScript scripts (`scripts/*.ts`), Vanilla HTML/JS/MJS frontend (`public/`), Vercel serverless (`api/[...route].mjs`, `src/vercel-function.mjs`).
- Local server: `server.mjs` (delegates to `src/server.mjs`).
- Core engines (`src/`): `draftEngine.mjs`, `draftState.mjs`, `draftAnalytics.mjs`, `counterEngine.mjs`, `scoring.mjs`, `itemRecommender.mjs`, `teamItems.mjs`, `teamIndex.mjs`, `gridHistory.mjs`, `historyAnalysis.mjs`, `escortAnalysis.mjs`, `profile.mjs`, `session.mjs`, `simulatorSession.mjs`, `lolIntel.mjs`.
- Intel dataset: `scripts/build-lol-intel.mjs` builds `public/lol-intel.json` (schema 1, extractor 2) from the local GRID LoL archive. `scripts/build-global-draft-index.ts` reads `meta/teams.csv` by the `team_id` column and keeps `lol` rows only.
- Intel UI: `public/intel.html` is split into Team, Player, and Overview & Lineage sub-tabs (hash-driven in `public/intel.js`). Takeaway text for the Record and Draft cards comes from `public/intel-coach.mjs`, covered by `tests/intelCoach.test.mjs`.
- Frontend pages (`public/`): `index.html`, `simulator.html`, `history.html`, `replay.html`, `scenario.html`, `story.html`, `teams.html`, `how-to-use.html`, `methodology.html`, `intel.html`, and the legal/info pages.
- Tests (`tests/`): Node test suite covering engines, UI smoke tests, legal pages, replay modes, slider declarations, and Vercel routing.

## Token-Saving & Exploration Rules (STRICT)
1. **NEVER read or scan** these large/generated files unless explicitly instructed:
   - `package-lock.json`
   - `data/*.json`
   - `src/fixture.json`, `src/fixture-multi.json`, `src/global-draft-index.json`, `src/team-index.json`, `src/champion-roles.json`
   - `public/sample-replay.json`, `public/fzstd.mjs`
   - `artifacts/*`
   - `docs/process/*`
2. Use targeted file reads (`@path/to/file`) or `rg` / `ls` with limited output instead of dumping full directory trees or large files.
3. Prefer reading `package.json`, `README.md`, and `docs/00-MASTER-PLAN.md` / `docs/07-DEVPOST-SUBMISSION.md` first when you need project context.
4. Do NOT rewrite working modules unnecessarily; make minimal, surgical edits and verify with targeted test files (`node --test tests/<file>.test.mjs`) before running full suites.
5. Keep all summaries concise and structured.
