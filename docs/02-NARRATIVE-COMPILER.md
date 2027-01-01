# Cross-Series Narrative Compiler — Technical Specification

> Current state: this is the fallback direction and was not built as a standalone feature. The shipped `/replay` and `/history` review cues plus `/intel` series trends are separate, bounded views and do not implement an LLM causal-rule compiler.

## 1. Problem Statement

Existing scouting tools output **aggregates**: win rates, pick rates, ban distributions. Coaches consistently say the same thing: "Give me numbers and I still don't know what they'll do." The Narrative Compiler turns GRID event timelines into **causal rules** that a coach can act on.

## 2. Core Output Format

A compiled narrative is a list of **causal rules** with confidence scores:

```
IF [opponent jungler] secures first Voidgrub before 8:00,
THEN [opponent mid] roams to bot lane within 90 seconds
     in 14/18 observed series (77.8%, Wilson 95% CI: 54.8%–91.0%).

IF [opponent support] is denied their top comfort champion in Game 1,
THEN their Game 3 first-pick shifts from engage support to enchanter
     in 11/13 observed series (84.6%, Wilson 95% CI: 57.8%–95.7%).
```

These are **actionable**: a coach can ban the first Voidgrub jungler, or force the support off their comfort pick early.

## 3. Data Pipeline

### Event Extraction (`scripts/extract-narrative-events.ts`)
For each series in the sample, stream the `.jsonl.zst` feed and extract:
- **Objective events**: `voidgrub-killed`, `dragon-killed`, `herald-killed`, `baron-killed`, with timestamps and team IDs.
- **Kill events**: timestamp, killer, victim, position (if available).
- **Draft events**: pick/ban order.
- **Game outcome**: `winner_team_id`.

### Rule Mining (`src/engine/narrativeMiner.ts`)

This is **not** an LLM-first pipeline. It is a deterministic frequent-pattern miner first, LLM second.

1. **Window alignment**: For each series, align events to a relative timeline (e.g., minute 0 = game start).
2. **Pattern candidates**: Generate candidate rules of the form `IF [event A in window W1] THEN [event B in window W2]`.
3. **Support and confidence**: Count occurrences across the sample. Keep rules with `support >= 5` and `confidence >= 0.70`.
4. **Wilson interval**: Every rule carries a 95% Wilson interval, following the approach DraftLab uses for win-rate claims.
5. **LLM narration (optional)**: Pass the top 20 rules to Junie/Claude with the prompt: "Rewrite each rule as a one-sentence coaching instruction. Do not add claims not present in the data." The LLM is a **phrasing layer**, not the miner.

```typescript
interface CausalRule {
  antecedent: { eventType: string; timeWindow: [number, number]; teamRole?: string };
  consequent: { eventType: string; timeWindow: [number, number]; teamRole?: string };
  support: number; // number of series where antecedent occurred
  confidence: number; // P(consequent | antecedent)
  wilsonLower: number;
  wilsonUpper: number;
  narrative: string; // LLM-rewritten one-sentence instruction
}
```

## 4. Demo Flow (3-Minute Video)

- **0:00–0:20**: Show a coach staring at a spreadsheet of win rates. Hook: "This is what scouting looks like. Numbers without actions."
- **0:20–1:00**: Show the Narrative Compiler output for a real opponent. Highlight one rule: "If Cloud9 Kia's jungler secures first Voidgrub, their mid roams bot within 90 seconds 77% of the time." The coach clicks "Ban the Voidgrub jungler" and the tool shows the historical impact.
- **1:00–1:40**: Show the rule-mining pipeline: the deterministic miner, the Wilson intervals, and the LLM phrasing layer. Emphasize that every rule is auditable.
- **1:40–2:30**: JetBrains Air workflow: the agent that generated the pattern-mining code and the edge-case tests (e.g., series with missing timestamps).
- **2:30–3:00**: Wrap-up.

## 5. Differentiation

> Fearless Draft Room's AI Brief Generator rephrases aggregates. The Narrative Compiler **discovers causal chains from raw timelines** and validates them with frequent-pattern mining before any LLM touches the text. The AI is constrained to phrasing, not invention.

## 6. Historical proposal notes (not executed)

This section records the proposed agent workflow, not a shipped implementation. The repository has no `narrativeMiner.ts`, LLM phrasing layer, or session artifact proving that this fallback was executed; the current `/replay`, `/history`, and `/intel` surfaces remain deterministic, bounded views as stated above. For actual implementation evidence, see [`docs/08-AI-WORKFLOW-STORY.md`](08-AI-WORKFLOW-STORY.md).
