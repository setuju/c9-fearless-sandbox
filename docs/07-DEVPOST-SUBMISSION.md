# Devpost Submission Draft

## Project description

Coach Stress-Test Sandbox is a local-first rehearsal environment for practicing draft decisions against a hidden historical opponent and reviewing observed match evidence. Instead of revealing the next recorded pick or ban up front, it asks the coach to commit a forecast first, then reveals the historical action and explains the comparison.

The app is organized by coaching job: `/simulator` runs a 20-action freeform draft with Data Dragon visuals, curated lane counter data, and item recommendations; `/teams` compares sample-bounded team patterns; `/intel` provides Team, Player, and Overview & Lineage scouting over 44 teams, 282 players, 158 champions, and 1,697 finished session-valid games; `/replay` reconstructs synthetic, browser-uploaded, or configured local GRID games; and `/history` plus `/scenario` run the hidden-action forecast loop. Each figure is labeled MEASURED, DERIVED, ADVISORY, or HEURISTIC, and rates show denominators with insufficient-data states below three games.

The demo profile summarizes Karmine Corp’s role-tagged picks and bans from eight earlier GRID series. The scenario is a later Karmine Corp vs Team Vitality series, held out from every profile aggregate. The app automatically assigns the coach to the other team, so the profiled Karmine Corp side remains the hidden opponent throughout the run.

After the final call, the debrief reports agreement across action type/character, mapped role, mapped archetype, and replay position, alongside coverage and missing-component names. Replay’s default Coach presentation surfaces a verdict, domino chain, action prompts, and jump markers before Analyst-only identifiers and JSON; Full ZST preserves the loaded sequence and shares the same scrubber state. A small Node ESM app serves the local experience and Vercel functions; the checked-in assets are derived or synthetic rather than raw GRID feeds.

## Methodology and limitations

For each forecast, the detailed score uses normalized components with weights: action `0.25`, role `0.25`, archetype `0.35`, and slot `0.15`. The action component splits its weight evenly between action type and character. Role agreement checks overlap in curated champion roles; archetype agreement uses overlap relative to the union; slot agreement decays with distance from the actual slot. Coverage is the sum of weights for components that can be computed. Missing components are omitted and the remaining weights renormalized.

The slot is exposed by the replay, so slot agreement is labeled replay-position agreement rather than an independent opponent-prediction signal. The profile describes a small sample of eight series, and role/archetype coverage depends on a curated champion map. Neither the profile nor score identifies an optimal draft or measures match outcomes. **This is a training proxy, not match-outcome correctness.**

## Data boundary

Profile series: `2759614`, `2759883`, `2760297`, `2748706`, `2748710`, `2748715`, `2748721`, and `2748724`. Held-out scenario: `2765819` (February 16, 2025). The fixture builder validates dates and joins, streams `.jsonl.zst` feeds, and writes canonical and app-local JSON assets below the 500 KB limit. The Intel Info dataset (`public/lol-intel.json`, about 2.1 MB) is generated offline from the local archive; it is a derived artifact, not a live feed or raw GRID data. GRID starter data is licensed for hackathon use only; no raw feed is included. The production demo is available at <https://c9-fearless-sandbox-ec0track.vercel.app>.

## Status

The Intel Info tab, its DIKW-labeled dataset, item-intel and per-game trend views, replay modes, and route-level mobile/glass work are implemented and covered by the current test suite (`npm test`: 360 pass; `npm run test:vercel`: 12 pass). The larger Sky’s The Limit Bento Grid redesign, motion choreography, Chart.js charts, dnd-kit interactions, and Three.js background are not claimed as finished.

## JetBrains tools and AI workflow

Junie was used for planning, implementation, test authoring, and documentation in this work. The repository contract is Node `26.15.1` or later patched `26.x`; Vercel CLI 66.6.0 was used for a local build/dev check. No Air, WebStorm, Rider, or IntelliJ usage is claimed because no such use is evidenced for this implementation.

## Links

- YouTube demo: **[Add demo URL]**
- Live deployment: <https://c9-fearless-sandbox-ec0track.vercel.app>
- Source repository: <https://github.com/setuju/c9-fearless-sandbox>