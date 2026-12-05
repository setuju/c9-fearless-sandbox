# AI Workflow Story — Evidence-Bounded Draft

## Agent and evidence

Junie was the AI coding agent used during this work. The plan and session reference are in `.junie/plans/hackathon-direction-spec.md` (`session-261204-105253-9f0u`); user approvals for the data-extraction fallback and profile-opponent invariant are recorded there. The work used Junie plus Node’s test runner, Vitest, and Vercel CLI 66.6.0 for local checks. Air, WebStorm, Rider, and IntelliJ use is not claimed.

## Accepted AI-assisted changes

1. **Streaming fixture builder and validated fallback** — `scripts/build-multi-series-fixture.ts` incrementally decodes GRID feeds, validates the selected dates and game sequences, and keeps the held-out series out of profile actions. When delta game IDs did not match metadata, the user-approved fallback used the final full series state with single-session, game-count, and unique-sequence checks. Its report logged every relevant skip with a reason code; no final draft action was dropped.
2. **Profile-only endpoint and complete debrief** — `src/profile.mjs`, `/api/profile`, and the UI aggregate only the eight prior series, return no scenario draft actions in the profile response, and reveal every detailed attempt only after the run is complete.
3. **Deployment and regression corrections** — the Vercel `includeFiles` setting was changed to a string glob after the CLI rejected an array; tests now cover the app-local runtime assets and hidden action flow.
4. **Coach/profile invariant and resumable sessions** — `src/session.mjs` derives the coach as the non-profile team, rejects the profiled team as coach, and uses version-2 tokens containing `coachTeamId` so stateless requests reconstruct the same hidden opponent.

## Rejected approaches and claims

- A direct delta-game-ID join was not retained: three observed delta IDs were absent from the metadata, so accepting or dropping them silently would risk a partial profile. The final full-state fallback is guarded and reason-coded instead.
- A stale slot-11 delta disagreed with the final full state. The builder logs it as superseded and uses the authoritative terminal action; it does not pretend the conflict was absent.
- The slot component was not described as an independent prediction signal because the slot is visible in the replay. The composite score is not called correctness, optimality, or a match-outcome metric.
- Air/WebStorm/Rider/IntelliJ claims were omitted because this implementation has no evidence those tools were used.

## Verification trail

- App tests: `npm test` — 23 passed.
- Vercel handlers: `npm run test:vercel` — 2 passed.
- Fixture parser tests: `npx vitest run tests/multi-series-fixture.test.ts` — 6 passed.
- Vercel CLI local build and `vercel dev` were verified from `c9-fearless-sandbox`; no production deployment was created. The temporary CLI project-link metadata and downloaded preview environment file were removed after verification.
- Relevant commits include fixture `5690d16`, scoring `b40f417`, profile/debrief `f2fca60`, regression coverage `b9970f5`, Vercel/docs `dd10032`, and coach-side invariant `2b4c26a`.