# Coach Stress-Test Sandbox — Technical Specification

> Current state: this is the original hidden-opponent design specification. The shipped product is now split across `/simulator`, `/teams`, `/intel`, `/replay`, `/history`, and `/scenario`; see `README.md` for the maintained route contract. The specification remains useful for the historical forecast/debrief boundaries but does not describe every current UI surface.

## 1. Problem Statement

Every existing Fearless tool assumes the coach has **complete information**: the opponent's identity, their historical tendencies, and the full series state. In reality, coaches prepare under time pressure, with incomplete scouting, and must make irreversible decisions (a champion picked in Game 1 is locked for the rest of the series). The most expensive coaching mistakes in Fearless are not "wrong bans" — they are **premature self-burn** (using a flex champion too early) and **wasted denial** (banning a champion the opponent was never going to pick).

No existing tool trains the coach to avoid these mistakes. The Stress-Test Sandbox does.

## 2. Core Interaction Loop

1. **Scenario generation.** The system selects a real GRID LoL Bo3/Bo5 series where the opponent is hidden. The coach sees only a **macro tendency profile** (aggregated across the opponent's last 20 series): first-pick rate by role, ban-target distribution, average Game 3+ comfort-pool shrinkage.
2. **Sequential drafting.** The coach makes picks/bans step by step. At each step, the system knows the **real historical opponent's action** at the same draft slot.
3. **Scoring.** The coach is evaluated on two axes:
   - **Decision Consistency**: Did the coach's action align with the historical opponent's tendency given the visible information? (Not "did they pick the same champion" — did they act consistently with the opponent's *pattern*?)
   - **Pool-Burn Efficiency**: Did the coach's action preserve their own flex depth and/or exploit the opponent's projected Game 3+ vulnerability?
4. **Debrief.** After the series, the coach sees where their decisions diverged from the optimal historical line, and *why* — e.g., "You banned Orianna in Game 1; the historical opponent's mid laner had a 72% comfort fallback to Sylas, so the denial value was 0.18, not the 0.54 you assumed."

## 3. Data Pipeline

### Input Files (from `stl-hackathon-2026-grid-starter`)
- `lol/series.csv` → filter series by `event` (LCS, LCK, LEC, LTA) and `format` (Bo3/Bo5).
- For each series, stream `lol/events_{series_id}_grid.jsonl.zst`.
- Extract draft events: `team-banned-character` and `team-picked-character`. Each event has a timestamp, team ID, and character ID.

### Index Construction (`scripts/build-sandbox-index.ts`)
Build a JSON index with one record per draft slot (1–20) per game:

```typescript
interface SandboxDraftSlot {
  seriesId: string;
  gameNumber: 1 | 2 | 3 | 4 | 5;
  draftSlot: number; // 1-20
  side: 'BLUE' | 'RED';
  actionType: 'PICK' | 'BAN';
  championId: string;
  role: Role;
  opponentTeamId: string;
  priorBurnSet: string[]; // champions locked before this game
  visibleTendencyContext: {
    firstPickRateByRole: Record<Role, number>;
    banTargetDistribution: Record<Role, string[]>;
    avgComfortShrinkage: number; // 0-1
  };
}
```

The index should be **deterministic and small** (< 2 MB for a 200-series sample). Do not index the full 745 series — sample 50–100 series for the demo.

### Scoring Engine (`src/engine/sandboxScorer.ts`)

```typescript
function scoreDecisionConsistency(
  coachAction: { championId: string; actionType: 'PICK' | 'BAN' },
  historicalAction: { championId: string; actionType: 'PICK' | 'BAN' },
  visibleContext: VisibleTendencyContext
): number {
  // 1. Role alignment: did the coach act on the role the opponent historically targets?
  const roleMatch = historicalAction.role === coachAction.role ? 1 : 0.3;

  // 2. Champion-class alignment: did the coach pick a champion in the same
  //    archetype cluster (e.g., "engage support" vs "enchanter")?
  const classMatch = championClassSimilarity(coachAction.championId, historicalAction.championId);

  // 3. Timing alignment: was the action made at the historical slot?
  const timingMatch = historicalAction.draftSlot === coachAction.draftSlot ? 1 : 0.5;

  return 100 * (0.4 * roleMatch + 0.4 * classMatch + 0.2 * timingMatch);
}
```

The **Pool-Burn Efficiency** score reuses the `computePlayerPoolBurn` function from the existing blueprint, applied to the coach's own team and the hidden opponent's roster (derived from the historical series).

## 4. UI / Demo Flow (3-Minute Video)

- **0:00–0:20**: Show the coach facing a hidden opponent. Only the tendency profile is visible. Hook: "Coaches prepare blind. This trains them for the blind."
- **0:20–1:10**: The coach makes three decisions. After each, the system reveals the historical opponent's actual action and shows the consistency/efficiency scores with a one-line explanation.
- **1:10–1:50**: The debrief screen: a timeline of the coach's decisions vs. the optimal historical line, with the biggest divergence highlighted.
- **1:50–2:30**: JetBrains Air + Junie workflow: show the agent that generated the scenario variants and the test suite for `sandboxScorer.ts`.
- **2:30–3:00**: Wrap-up: "Built with GRID data, JetBrains Air, and deterministic scoring. Open-source."

## 5. Differentiation Statement

> Fearless Draft Room and C9 DraftForge are **command centers** — they show the coach the state of the draft. The Stress-Test Sandbox is a **flight simulator** — it puts the coach in a decision loop with incomplete information and scores their judgment. No other Category 2 submission trains the coach, rather than informing them.

## 6. JetBrains Usage Log (for Bonus Story)

- **Junie Lite** generated the `SandboxDraftSlot` index builder from a natural-language spec. The agent's first draft missed the `priorBurnSet` field; we caught it in review and asked for a revision.
- **JetBrains Air** ran two agents in parallel: one on the index builder, one on the Vitest suite for `scoreDecisionConsistency`. The Vitest agent found an edge case where `historicalAction.role` was undefined for ban events; we added a fallback.
- **Artifacts**: `.junie/sessions/sandbox-index-builder.json`, `.junie/sessions/sandbox-scorer-tests.json`, committed to the repo.
