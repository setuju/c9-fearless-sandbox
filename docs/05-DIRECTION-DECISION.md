# Direction Decision: Coach Stress-Test Sandbox

**Recommendation:** build the Coach Stress-Test Sandbox for Category 2. It rehearses decisions against a hidden historical opponent and scores consistency with observed behavior—not draft correctness or match outcomes. This spec does not claim a working product or GRID access.

## Why this direction

The [official judging criteria](https://cloud9.devpost.com/rules)—technological implementation, design, potential impact, and idea quality—are equally weighted. Category 2 permits coaching and analytics innovations beyond its featured blueprints. The Sandbox balances a feasible data workflow, a complete rehearsal loop, a real pre-match need, and a distinct interaction; it still depends on strong implementation and a working demo.

| Criterion | Sandbox fit |
|---|---|
| Technological implementation | A testable TypeScript replay can use local GRID feeds; demonstrate only real WebStorm/JetBrains work. |
| Design | Review tendencies, make a call, reveal the historical action, and debrief in one legible loop. |
| Potential impact | Help coaches rehearse with incomplete scouting without claiming match-outcome gains. |
| Idea quality | A hidden-opponent simulator differs from the repository’s organizer and aggregate-report framing. |

The **Cross-Series Narrative Compiler** remains a fallback, but its causal narratives need more validation. The **AR Tactical Overlay** has a distinct physical workflow but targets Category 1 and adds Unity/calibration risk here. Neither is the primary recommendation.

**Addendum (current shipped shape):** the app grew beyond the MVP spec. It now has a hub at `/`, a freeform simulator at `/simulator`, team scouting at `/teams`, Intel Info at `/intel`, local/browser GRID replay at `/replay`, the profile/forecast flow at `/history` and `/scenario`, and the evidence pages at `/story` and `/methodology`. Intel reads `public/lol-intel.json` (44 teams, 282 players, 158 champions, 1,697 finished session-valid games) and labels each metric MEASURED, DERIVED, ADVISORY, or HEURISTIC. The decision above is unchanged; this addendum records the shipped boundaries rather than claiming the unimplemented Bento/Chart.js/dnd-kit/Three.js redesign.

## MVP data and evidence boundary

Use only the official GRID starter cloned locally, with `STL_DATA_DIR` pointing to its root:

- `STL_DATA_DIR/lol/series.csv` — documented columns include `series_id`, `event`, `stage`, and feed-path information.
- `STL_DATA_DIR/lol/events_{series_id}_grid.jsonl.zst` — compressed per-series feed; inspection scripts expect JSONL envelopes with `occurredAt` and `events`. Draft types: `team-banned-character` and `team-picked-character`.

Normalize each action to series/game, slot/order, type, team, and target character. Scripts probe `type`/`event_type`, `team_id`/`teamId`, and `character_id`/`champion_id`/`characterId`; these are not a complete schema contract. Role/archetype sources are unverified: use only validated or curated mappings and record missing data.

**Repository facts:** the paths/types are documented; `scripts/inspect-events.ts` contains the envelope and field probes; `package.json` lists `fzstd`, `tsx`, `typescript`, and `vitest`; `tsconfig.json` targets ES2022 with bundler resolution. GRID availability and IDE access are unverified. The configured project root contains IDE metadata only; substantive files are in its parent.

**GraphQL is excluded:** no Series State endpoint or schema is documented. Add it only if Phase 0 verifies both; the MVP reads local files.

## Coach loop and scoring contract

1. Select a held-out series and resolve its opponent and draft sequence. Build the visible profile only from that opponent’s eligible prior series—never the held-out or later series—using verified team identity and chronology.
2. Show the profile and public draft state, hiding opponent identity and the next historical action. At each slot, the coach forecasts the opponent’s next pick/ban, target, and intended slot before reveal.
3. Reveal the historical action, show component comparisons, and repeat for a short sequence. Debrief with sample counts and coverage. Deterministic ordering/tie-breaking must reproduce the same scenario and score.

The 0–100 **historical-pattern consistency** score is a training proxy, not match outcome, draft strength, or optimality. Baseline: `100 × (0.25 × action + 0.25 × role + 0.35 × archetype + 0.15 × slot)`, with components in `[0,1]`. Action compares pick/ban and target; role/archetype use verified labels; slot is 1 for an exact match and declines with distance. Show components and weights. Omit unavailable components, renormalize remaining weights, and report coverage—never silently impute a match. The score reflects one historical path, not “correctness” or an optimal line.

## JetBrains workflow and demo

Use **WebStorm 2026.3** for TypeScript, as planned in the master plan; Rider is for the Unity/AR alternative and is unnecessary here. Show Air/Junie only with reviewable evidence of work actually performed. This spec claims no Air session, IDE login, or product implementation; verify access in Phase 0.

**Target end-to-end video: 2:50 maximum** (after the product exists):

- **0:00–0:25:** open a hidden-opponent scenario and show its prior-series profile without revealing identity.
- **0:25–1:20:** commit three draft forecasts/actions; reveal each historical action only after commitment.
- **1:20–2:05:** inspect score components, sample size, and limitations; clarify it is not outcome correctness.
- **2:05–2:30:** show how the held-out series is excluded from profile construction.
- **2:30–2:50:** show WebStorm and only genuine Air/Junie work artifacts, if available. Do not stage or claim work that was not performed.

**Differentiation:** The repository frames Fearless Draft Room, C9 DraftForge, and DraftLab around draft/scouting organization and analytics (AI brief/copilot, target-ban/telemetry features, and Fearless-stat validation/Wilson intervals). The Sandbox is a **practice simulator**: hide the opponent, commit before reveal, and debrief against observed behavior. This complements their command-center workflows; it is not a new independent product audit.

## Phase 0 readiness gate (after spec approval, before feature work)

- The pre-implementation gate required Node.js `20.18.1+`; the shipped repository contract is now Node.js `26.15.1` or a later patched `26.x`, with the actual `process.version` recorded before each gate.
- Clone GRID outside the substantive repository, set `STL_DATA_DIR`, and confirm the CSV/feed exist. Availability is unverified.
- Prove **bounded-memory streaming** on one feed. The three inspection scripts use whole-file reads/decompression; `smoke-test.ts`’s “Streaming” label is not proof.
- Verify scaffold and ignore rules. The parent has TypeScript, `fzstd`, `tsx`, and `vitest`; `.gitignore` excludes `grid-starter/`, `*.zst`, `*.jsonl`, and `*.parquet`. The configured root contains only IDE metadata. README references `scripts/build-sandbox-index.ts`, absent from the supplied tree.
- Verify WebStorm 2026.3 and Air/Junie access (unverified).
- Smoke-check five series IDs and the first three decoded events from one feed against the normalized fields. Treat ambiguous schema fields as blockers to scoring.

Do not clone data, install dependencies, access IDE accounts, or implement features as part of this spec. Proceed to feature work only after this gate passes and the spec is approved.