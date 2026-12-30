---
sessionId: session-261230-081739-1l9n
---

# Requirements

### Overview & Goals
Refactor `lol_match_event_infographic_generator.html` (repo root) into a 100% deterministic (no AI, no LLM, no external inference) multi-match GRID telemetry viewer and 16:9 infographic exporter. Input is one or more `.zst`, `.jsonl`, or `.json` files. Records are filtered by match or series ID, shown per match and per game, and exported as a 1920x1080 PNG.

### Scope
**In scope**
- Multi-file input with per-file diagnostics.
- Strict ID filtering by `seriesId` (the match ID), with optional `gameId`.
- Deduplication by `(gameId, sequenceNumber, occurredAt)` and deterministic sorting.
- All-matches overview with a match/game switcher.
- Per-frame inspection (slider) and a composite trajectory view.
- Rule-based Tactical Briefing and What Went Wrong panels.
- Data Dragon `versions.json` and `item.json` resolution, `FALLBACK_ITEM_IDS`, and 1920x1080 PNG export.
- A local route so the root page and the engine module are served by `src/server.mjs`.
- Node tests for the pure engine.

**Out of scope**
- Any AI or LLM call, or any external inference API.
- Vercel routing changes. The root page is served by the local server only.
- Changes to other pages in `public/`.

### User Stories
- As an analyst, I want to drop several GRID files and enter a match ID, so that only that match's records load.
- As an analyst, I want an overview of every matched game (frame count, coordinate coverage, gold delta, gap warnings), so that I can pick a game quickly.
- As an analyst, I want to scrub frames to see HP, gold, net worth, inventory, and position at each step.
- As an analyst, I want a composite view that collapses stationary points into dwell nodes and draws movement polylines.
- As an analyst, I want rule-based briefing and post-mortem panels, where every claim traces to a metric.
- As an analyst, I want a 1920x1080 PNG export.

### Functional Requirements
1. **Ingestion**: accept multiple files. Zstd input is detected by magic bytes `28 B5 2F FD` and decoded through the existing `decodeGridFile`. Anything else is read as raw JSONL. Parse line by line, skip malformed lines, and record each skip with its line number and reason. A failing file reports its own error and does not block the others.
2. **Filtering**: keep only envelopes whose `seriesId` equals the requested match ID. If a `gameId` is entered, also require the record's game ID to match.
3. **Normalization**: deduplicate by `(gameId, sequenceNumber, occurredAt)`, then sort by the same fields. Identical input always gives identical output order.
4. **Match index**: list every matched game with frame count, coordinate coverage percent, gold delta, and status (complete, sparse, or gap warnings). Selecting a row switches the active game.
5. **Per-frame view**: a slider or stepper shows HP, gold, net worth, loadout value, inventory (Data Dragon icons, with `FALLBACK_ITEM_IDS` and a text fallback), and a minimap marker. Missing coordinates show a coverage warning, not an error.
6. **Composite view**: a toggle switches to the composite 1-frame trajectory. Consecutive points per player with `hypot(dx, dy) <= eps` and equal `alive` merge into a dwell node (`startSeq`, `endSeq`, `count`). Nodes connect into team-colored polylines with direction markers on the Summoner's Rift map.
7. **Tactical Briefing**: draft and role tags from picks and bans when present, gold, net worth, and loadout deltas at checkpoints, alive and structure counts, and dominant map sectors.
8. **What Went Wrong**: isolated deaths (nearest alive ally distance above a threshold), unspent gold while alive above a threshold, structure or objective losses while ahead in alive count, and sequence or coordinate gaps. Early sparse logs (sequence 1-23) produce explicit coverage warnings.
9. **Export**: 1920x1080 PNG via canvas. Missing or CORS-blocked images fall back gracefully.
10. **Compatibility**: `#2813` fallback parsing (`parseMatchEventText`, `DEFAULT_RAW_EVENT`) still loads as a single record.

### Non-Functional Requirements
- Deterministic: identical input gives identical output. No time-dependent or random behavior.
- Source labeling: rule outputs are labeled rule-based and derived from telemetry. They are never presented as measured rates.
- The page needs the local HTTP server. It does not work from `file://` because ES module imports are blocked there.

# Technical Design

### Current Implementation
- `lol_match_event_infographic_generator.html` (repo root, 1442 lines) is one valid document. There are no duplicate sections, and the `DEFAULT_RAW_EVENT` sample is intact. Its inline script handles one pasted record: `parseMatchEventText`, `renderInfographic`, `initDataDragonCatalog`, and `exportInfographicPng` (1920x1080 canvas).
- `public/history-upload.mjs` exports `decodeGridFile(fileName, data)`. It decompresses only when the name ends with `.zst`, accepts only `.zst` and `.jsonl`, enforces a 256 MiB cap, and requires strict UTF-8. Its `normalizeEvent` fills a missing `sequenceNumber` from the event index, which would hide real gaps. The engine must not reuse `normalizeEvent` or `buildGridReplayGames` for frames.
- `src/server.mjs` serves only allowlisted files, and every file is read from `public/` (`join(projectDirectory, "public", fileName)`). The root page is not reachable today. `/history-upload.mjs` and `/fzstd.mjs` are allowlisted, and `tests/historyUI.test.mjs` asserts those routes by regex.
- Real feed (sibling `~/saturumah/grid-starter/lol/events_<seriesId>_grid.jsonl.zst`): each line is an envelope with `seriesId`, `occurredAt`, a feed-level `sequenceNumber` starting at 1, and `events[]`. The first event is `grid-started-feed`.
- `scripts/build-multi-series-fixture.ts` reads player state from `state.game.*` (fallback `state.*`). Inventory is `state.game.inventory.items[{id, name}]`.

### Key Decisions
- **Shared ES module**: the pure engine lives in `public/lol-telemetry.mjs`. The page imports it, and Node tests import it directly. Rationale: testable without a browser, and it reuses the existing decoder.
- **One frame per deduplicated record**: a record is one event inside an envelope line, keyed by envelope `sequenceNumber`, `occurredAt`, and the game ID from `state.game.id`. Each player's state carries forward until the next update. Rationale: coverage gaps stay exact.
- **Two sequence numbers are kept apart**: envelope `sequenceNumber` (feed counter, used in the dedupe key and gap checks) and `state.game.sequenceNumber` (game number in the series, used only for the game index label).
- **Decoder reuse without a fork**: for zstd magic input, call `decodeGridFile` with a `.zst` name. For raw input, call it with a `.jsonl` name. `.json` is treated as raw JSONL.
- **Server route for the root page**: add a root-file branch in `src/server.mjs`. It serves `lol_match_event_infographic_generator.html` from the project root and allowlists `/lol-telemetry.mjs`. The page imports `/lol-telemetry.mjs`, and the engine imports `./history-upload.mjs` (served at `/history-upload.mjs`).

### Proposed Changes
- Add the pure engine: decode, parse, filter, dedupe, sort, frames, composite tracks, rules, and coverage.
- Rewrite the HTML inline script as a UI layer that calls the engine. Keep the Data Dragon catalog, item resolution, `FALLBACK_ITEM_IDS`, and PNG export.
- Keep `parseMatchEventText` for `#2813` fallback and map its result onto the same frame shape as a single record.
- Add the root-page and engine routes to `src/server.mjs`.

### Data Models / Contracts
```js
// public/lol-telemetry.mjs
export async function decodeInputFile(fileName, bytes) // -> { ok, text, diagnostics }
export function parseRecords(text, source) // -> { records, skipped[] } (line number + reason)
export function filterByIds(records, { matchId, gameId }) // strict seriesId, optional game id
export function dedupeAndSort(records) // key: gameId|sequenceNumber|occurredAt
export function buildFrames(records) // -> frames[]; players carry state forward
export function buildCompositeTracks(frames, eps, minDwell) // -> { nodes[], polylines[] }
export function buildTacticalBriefing(frames, options) // -> rule-tagged findings
export function buildWhatWentWrong(frames, options) // -> issues[] with ruleId, metric, threshold
export function coverageReport(frames) // -> { sequenceGaps[], missingCoords, sparseWarning }
```
Record field mapping (per player entity `state`): `id`, `side`; from `state.game` (fallback `state`): `money`, `loadoutValue`, `netWorth`, `totalMoneyEarned`, `currentHealth`, `alive`, `level`, `position {x, y}`, `inventory.items[{id, name}]`, `id` (game ID).
Defaults (named constants, tunable): `eps` = 150 map units, `minDwell` = 3 frames, isolated-death ally distance = 4000 units, unspent gold threshold = 1000 gold while alive. Every threshold is labeled as a rule heuristic.

### File Structure
- Added: `public/lol-telemetry.mjs` (pure engine).
- Added: `tests/lolTelemetry.test.mjs` (fixture tests and route assertions).
- Modified: `lol_match_event_infographic_generator.html` (imports the engine; UI and export).
- Modified: `src/server.mjs` (root-page route and `/lol-telemetry.mjs` allowlist entry).
- Read-only reference: `public/history-upload.mjs`, `public/fzstd.mjs`.

### Architecture Diagram
```mermaid
graph LR
  H["Root HTML page"] --> S["src/server.mjs"]
  H --> E["/lol-telemetry.mjs"]
  E --> D["decodeGridFile in history-upload.mjs"]
  D --> Z["/fzstd.mjs"]
  T["node test file"] --> E
```

### Risks
- **Pre-existing dirty tree**: `git status --short` lists untracked `.junie/plans/replay-collapse-*.md` and `pack_repo.py`. AGENTS.md says to stop and report when the tree is dirty. Confirm before implementation. These files are not touched by this change.
- **Test count**: AGENTS.md documents 270 unit tests and 12 Vercel tests. New tests change the total, so the actual totals are reported.
- **Coordinates**: many early records lack `position`. Dwell merging skips them rather than treating them as zero.
- **Extension gate**: `decodeGridFile` rejects other extensions. The wrapper must pass the correct name, as described above, without changing its existing tests.
- **Thresholds**: rule thresholds are heuristics. They are labeled as such and never presented as measured rates.

# Testing

### Validation Approach
- Node `node:test` unit tests for the engine, in `tests/lolTelemetry.test.mjs`. The fixture follows the real envelope shape (`seriesId`, `occurredAt`, `sequenceNumber`, `events[]`).
- A synthetic zstd frame built by hand, the same way `tests/historyUI.test.mjs` builds raw blocks, to test the magic-byte path and the raw JSONL fallback.
- Route assertions on `src/server.mjs`, in the style of `historyUI.test.mjs`.
- Gates from AGENTS.md: `npm test`, `npm run test:vercel`, and `CHROME_BIN=/usr/bin/chromium npm run verify:step27` (the UI is touched).

### Key Scenarios
- Two series IDs in one input: only the requested ID survives filtering.
- Optional `gameId` narrows to one game.
- Duplicate records with the same `(gameId, sequenceNumber, occurredAt)` collapse to one.
- Output order is identical across shuffled input.
- Consecutive stationary points merge into one dwell node with correct `startSeq`, `endSeq`, and `count`.
- Moving points produce a polyline in sequence order.
- Briefing and What Went Wrong return the expected rule ids on a known fixture.
- The root route and `/lol-telemetry.mjs` are allowlisted in `src/server.mjs`.

### Edge Cases
- Malformed JSON line: skipped, with a diagnostic recording the line number.
- Corrupt `.zst`: that file fails with its own error, and the others still load.
- Raw JSONL under a `.zst` name: falls back to raw parsing.
- Sequence 1-23 with no coordinates: coverage warning, no crash.
- Missing `alive` or `position`: merge and rule code skip the record.
- `#2813` fallback record still parses and renders.

### Test Changes
- Add `tests/lolTelemetry.test.mjs`. `npm test` picks it up through the `tests/*.test.mjs` glob.
- Leave existing `historyUI` tests unchanged. `decodeGridFile` behavior stays as is.
- Report the actual `npm test` and `npm run test:vercel` totals.

# Delivery Steps

### ✓ Step 1: Create backup, audit fields, and build ingestion engine
`public/lol-telemetry.mjs` decodes input, parses JSONL, filters by match ID, and sorts deterministically.

- Create backup branch `backup/lol-telemetry-<timestamp>` before editing, as AGENTS.md requires for refactors.
- Audit one real sibling feed (`events_<seriesId>_grid.jsonl.zst`) and confirm the field mapping listed in the Technical Design.
- Add `decodeInputFile`: magic-byte detection, `decodeGridFile` with a `.zst` or `.jsonl` name, and `.json` read as raw JSONL.
- Add `parseRecords` that skips malformed lines and records each skip with line number and reason.
- Add `filterByIds` for strict `seriesId` matching with optional `gameId`.
- Add `dedupeAndSort` keyed by `(gameId, sequenceNumber, occurredAt)`.
- Add `tests/lolTelemetry.test.mjs` covering ID filtering, dedupe, deterministic order, malformed lines, and corrupt zstd.

### ✓ Step 2: Build frame model, composite tracks, and coverage
Frames carry player state forward, and composite tracks collapse stationary points into dwell nodes.

- Add `buildFrames`: one frame per record, with state carried forward for position, money, loadoutValue, netWorth, currentHealth, alive, and inventory.
- Add `buildCompositeTracks(frames, eps, minDwell)` merging consecutive points with `hypot(dx, dy) <= eps` and equal `alive` into dwell nodes with `startSeq`, `endSeq`, and `count`.
- Build polylines from node centroids in sequence order, skipping records with no position.
- Add `coverageReport` for sequence gaps, missing coordinates, and the sequence 1-23 sparse warning.
- Extend the test file with merge, polyline, and coverage cases.

### ✓ Step 3: Add deterministic briefing and What Went Wrong rules
Rule functions return labeled, metric-backed findings. They make no AI claims and no measured-rate claims.

- Add `buildTacticalBriefing`: draft and role tags when present, checkpoint gold and loadout deltas, alive and structure counts, and dominant map sectors.
- Add `buildWhatWentWrong`: isolated deaths, unspent gold while alive, structure losses while ahead in alive count, and coverage gaps.
- Give each issue a `ruleId`, the metric value, and the threshold used.
- Add fixture tests asserting the expected rule ids for a known input.

### * Step 4: Rewrite the HTML UI and add server routes
The root page loads multiple files, lists matches, and renders per-frame and composite views, served by the local server.

- Add the `/infographic` route (HTML read from the project root, with a route-specific relaxed CSP for inline script, inline style, and the Tailwind CDN), the `/lol-telemetry.mjs` allowlist entry, and the `/mcp` route (Riot MCP) in `src/server.mjs`. `/` stays the hub page.
- Replace the single-record flow in `lol_match_event_infographic_generator.html` with multi-file input and a match ID field.
- Add the match index with frame count, coverage percent, gold delta, and status, plus a switcher.
- Add a frame slider driving the card, inventory, and minimap.
- Add a composite toggle that draws team-colored polylines and dwell markers on the minimap.
- Add the Tactical Briefing and What Went Wrong panels.
- Keep Data Dragon `versions.json` and `item.json` resolution, `FALLBACK_ITEM_IDS`, `#2813` fallback parsing, and 1920x1080 PNG export.
- Add route assertions to `tests/lolTelemetry.test.mjs`.

###   Step 5: Run gates and confirm the page
The engine, page, and existing suites pass together.

- Run `npm test` and report the total, with the new file included.
- Run `npm run test:vercel` and confirm it stays green.
- Run `CHROME_BIN=/usr/bin/chromium npm run verify:step27` and confirm it prints `STEP 27 PASSED`.
- Confirm the root page loads under the local server, the `#2813` sample still renders, and the PNG export produces a 1920x1080 canvas.