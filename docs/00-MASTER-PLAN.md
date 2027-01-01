# Master Plan — Cloud9 × JetBrains Hackathon 2026

> **Current implementation note (2027-01-01):** This master plan records the original strategy. The shipped repository contract is Node `26.15.1+` with a vanilla Node/Vercel app and raw-CDP verification. Current routes are `/simulator`, `/teams`, `/intel`, `/replay`, `/history`, and `/scenario`; read [`README.md`](../README.md) and [`HANDOFF.md`](../HANDOFF.md) for the maintained route, evidence, MCP, and licensed-GRID boundaries. The WebStorm/Air and GraphQL items below are historical planning options, not claims that those tools or endpoints were used in the final implementation.

## Submission Target
- **Category 2** (LoL Macro Scouting & Draft Management) — $6,000 first prize + GDC travel.
- **Bonus**: Best AI-Powered Workflow Story — $1,000.

## Why Not Another Draft Organizer
The Category 2 leaderboard is saturated with Fearless draft boards. Fearless Draft Room alone covers 466 series, 1,041 games, rule-generated "How to Win" insight cards, and an AI Copilot that re-evaluates after every action. C9 DraftForge adds pool-squeeze target bans, Summoner's Rift telemetry, and Junie-authored TDD. DraftLab validates its Fearless engine against 909 games and adds Wilson intervals to every win-rate claim. Adding another board is a losing strategy.

## Winning Strategy
Build a tool that **changes what the coach does**, not another screen that shows what the coach already knows.

## Recommended Direction: Coach Stress-Test Sandbox
See `docs/01-STRESS-TEST-SANDBOX.md` for the full spec.

## Fallback Direction: Cross-Series Narrative Compiler
See `docs/02-NARRATIVE-COMPILER.md`.

## Stretch / Category 1 Direction: AR Tactical Overlay
See `docs/03-AR-TACTICAL-OVERLAY.md`.

## Data Rules
- Clone `stl-hackathon-2026-grid-starter` **next to** the project directory.
- Use `STL_DATA_DIR` env var to point at it.
- `.gitignore` must exclude `stl-hackathon-2026-grid-starter/` and all `*.zst`, `*.jsonl`, `*.parquet`.
- The starter's `lol/series.csv` lists every LoL series with `series_id`, `event`, `stage`, and feed path.
- Draft actions are extractable from the event feed as `team-banned-character` / `team-picked-character` events, or via Series State GraphQL `processed.draft` with `event_type` and `target_name`.

## JetBrains Toolchain
- **WebStorm 2026.3** for TypeScript/React/Vite. Enable JetBrains Air plugin and Junie Lite.
- **Rider 2026.1** for Unity AR Foundation (stretch direction).
- **Air sessions**: Run Junie and one other agent (Codex or Claude) in parallel on separate modules. Review diffs side-by-side.
- **Evidence**: Commit `.idea/`, `.junie/guidelines.md`, and `.junie/sessions/` (redacted if needed). Judges look for this.
