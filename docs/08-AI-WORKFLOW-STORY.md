# AI Workflow Story — Evidence-Bounded

## Agent and evidence

Junie was the AI coding agent used during implementation. The plan and session reference are in `.junie/plans/hackathon-direction-spec.md` (`session-261204-105253-9f0u`); the plan records user approval for the data-extraction fallback and profile-opponent invariant. The work was checked with Node’s test runner, Vitest, and Vercel CLI 66.6.0. No `.junie/sessions/*.json` records are present in this checkout, so no session JSON can truthfully be committed as evidence. Air, WebStorm, Rider, and IntelliJ use is not claimed.

## Agent interaction evidence

| Agent interaction | What the agent produced | What was rejected or changed | What the final diff shows |
|---|---|---|---|
| GRID game join in the fixture builder | An initial direct join from `seriesStateDelta.games[].id` to `meta/games.csv` game IDs. | The IDs disagreed in three observed cases; after the build stopped, the user approved a guarded final-full-state sequence fallback rather than silently dropping records. | `scripts/build-multi-series-fixture.ts` gates the fallback on a single session, matching game counts, and unique sequence numbers. Its report records 22 reason-coded diagnostics (18 boundary markers, three ID fallbacks, and one stale action superseded); no final draft action was dropped. |
| Four-component scoring and tests | `scoreForecastDetailed()` and focused tests for component weights, coverage, missing-data renormalization, and slot distance. | The visible replay slot is not presented as an independent learned signal. No Wilson interval or normal-approximation implementation/rejection is evidenced by the checked-in scorer or tests, so that claim is omitted. | `tests/scoring.test.mjs` verifies 1/3/5-slot decay, coverage `0.4` when role metadata is missing, and renormalization; the profile/debrief tests cover per-attempt details. |
| Profile-opponent invariant | A version-2 stateless session contract deriving the coach as the team other than the profiled opponent. | The manual coach-side selector and client-supplied side were removed so the visible profile cannot disagree with the hidden opponent. | `src/session.mjs`, `src/api.mjs`, `public/history.js`, and related tests enforce Karmine Corp as the hidden team and carry `coachTeamId` across requests. |
| Freeform simulator page | Junie scaffolded `src/draftEngine.mjs` (20-step tournament sequence), `src/counterEngine.mjs` (lane-specific weights), and `src/simulatorSession.mjs` (stateful AI opponent). | A first pass used one weight set for all roles; it was changed because top lane gives lane matchup a `0.45` weight, while jungle gives team synergy a `0.30` weight. | Commit `6e39324` includes the simulator and 60 passing tests, including `draftEngine`, `counterEngine`, `simulatorSession`, and `simulatorUI`; the separate page/client files are `public/simulator.html` and `public/simulator.js`. |
| Vercel compatibility | Local serverless routes, runtime asset bundling, and regression checks. | A Vite build from the parent root was not treated as an app entry-point issue; no unrelated root `index.html` was added. | `vercel.json` bundles app-local runtime JSON; project settings were corrected to the app root and a production deployment was verified at <https://c9-fearless-sandbox-ec0track.vercel.app>. |

## Rejected approaches and evidence limits

- A direct delta-game-ID join was not retained because the identifiers did not match metadata. The final-state sequence fallback is user-approved and validated rather than permissive.
- The stale slot-11 delta disagreed with final full state; the builder logs it as superseded and keeps the authoritative terminal action.
- Slot agreement is called replay-position agreement because the slot is visible. The composite is not described as correctness, optimality, or match-outcome prediction.
- A claim that Air ran parallel sessions and merged their outputs is not supported by session records in this checkout, so it is not stated as fact. The user-requested session-log commit is also not possible without actual source JSON; no synthetic session file was created.

## Verification trail

- App tests: `npm test` — 23 passed after the UI follow-up.
- Vercel handlers: `npm run test:vercel` — 2 passed after the UI follow-up.
- Fixture parser tests: `npx vitest run tests/multi-series-fixture.test.ts` — 6 passed.
- Vercel CLI 66.6.0 local build/dev checks were verified from the app root. On 2026-12-05, project settings were updated through the CLI to Root Directory `c9-fearless-sandbox`, framework Other, automatic build/output settings, and install command `npm install`. The initial production UI deployment for commit `4707b9b` became Ready in 8 seconds at <https://c9-fearless-sandbox-ec0track.vercel.app>. Live HTTP checks returned 200 for the page, JS, CSS, and `/api/profile` (Karmine Corp, eight series, 80 samples, no scenario actions); `POST /api/sessions` returned 201 with `hiddenTeamId: "53165"`. No browser-console test was performed.
- Relevant commits include fixture `5690d16`, scoring `b40f417`, profile/debrief `f2fca60`, regression coverage `b9970f5`, Vercel/docs `dd10032`, and coach-side invariant `2b4c26a`.