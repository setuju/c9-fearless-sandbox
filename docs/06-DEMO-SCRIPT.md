# 2:50 Demo Script

This walkthrough uses the checked-in held-out fixture and local app. Start Game 1; the app derives the coach as the team opposite Karmine Corp, so the profile team is the hidden opponent.

| Time | Screen/action | Narration |
|---|---|---|
| 0:00–0:25 | Show the Profile Card and setup. Point to eight prior series, the 80 team actions, and the matchup line. | “This is a coach rehearsal, not a draft optimizer. The card summarizes Karmine Corp’s role-tagged picks and bans from eight earlier series. For this later Karmine Corp–Team Vitality scenario, the app automatically keeps Karmine Corp on the hidden side.” |
| 0:25–1:05 | Start Game 1. Submit three forecasts: ban Ivern, ban Zyra, ban Mel. Show each reveal only after the call is locked. | “The coach sees the slot and the public board, but not the next action. I commit each call first; only then does the recorded action appear. A match here means agreement with this historical action, not that the call was strategically correct.” |
| 1:05–1:45 | Use a quick cut to submit the remaining seven calls and finish the run. Show the final debrief table. | “The complete run contains ten hidden-side forecasts. The debrief exposes action, role, archetype, replay-position agreement, total, coverage, and any missing components. Missing role data is excluded and the remaining weights are renormalized; the replay slot is already visible, so it is not an independent opponent signal.” |
| 1:45–2:20 | Return to the Profile Card and show its eight IDs. Briefly show `data/fixture-multi.json` with the profile IDs separated from scenario `2765819`. | “The held-out series is later than every profile series and never contributes to these aggregates. The profile endpoint returns the historical summary only—it does not send the scenario’s draft actions before a forecast. The derived fixture is under 500 KB; raw event feeds are not committed.” |
| 2:20–2:50 | Show the plan and test output, then the local Vercel build/dev result. | “Junie helped implement the builder fallback, profile endpoint, coach-side invariant, and regression tests. The Vercel build and local Vercel dev flow were checked from the app root; no live deployment was created. No Air, WebStorm, Rider, or IntelliJ use is claimed.” |

**End card:** “This is a training proxy, not match-outcome correctness.”