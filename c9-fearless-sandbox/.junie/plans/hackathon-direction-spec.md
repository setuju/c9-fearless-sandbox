---
sessionId: session-261204-105253-9f0u
---

# Requirements

### Goal
Recommend the highest-potential direction for the Cloud9 × JetBrains Hackathon 2026, Category 2, prepare the technical spec, then reconnoiter the workspace and available GRID data and build the Coach Stress-Test Sandbox application.

### Rationale and scope
- It addresses the Category 2 coaching/scouting audience with a distinct decision-training interaction, not another Fearless draft organizer. It offers a concrete, judge-visible product flow and a stronger originality story than another aggregate report.
- The official rules weight technological implementation, design, potential impact, and idea quality equally; the Category 2 description permits coaching and analytics innovations. The Narrative Compiler is a viable fallback but its causal claims need stronger data validation; the AR Overlay is a Category 1 direction.
- The spec will cover exact MVP data inputs, the interaction/scoring loop, JetBrains workflow, a sub-three-minute demo, and differentiation from Fearless Draft Room, C9 DraftForge, and DraftLab.
- The approved spec is the basis for feature work. Reconcile the configured project root with the substantive parent repository before writing files; do not clone GRID or install dependencies without first checking current availability and state.

### Acceptance criteria
- A Markdown spec recommends one direction with a concise comparison grounded in the official judging criteria.
- It identifies the MVP's local GRID files and event types, explains its scoring limits, and distinguishes confirmed repository facts from items requiring Phase 0 validation.
- It describes a coherent demo and makes no unsupported claim that the system identifies the objectively optimal draft action.
- The sample application is deployable and testable on Vercel from the configured project folder, with all runtime files/data available within the deployment boundary.
- The requested GitHub delivery is limited to intended application/deployment files, authenticated as `setuju`, and pushed only after verification.

# Technical Design

### Current implementation and references
- `docs/00-MASTER-PLAN.md` names the Coach Stress-Test Sandbox as the Category 2 recommendation and lists the local GRID data rules and WebStorm toolchain.
- `docs/01-STRESS-TEST-SANDBOX.md` describes the hidden-opponent training loop, picks/bans, scoring, and demo. Its scoring example needs tighter contracts: the score should be presented as historical-pattern consistency, not outcome correctness or an “optimal historical line.”
- `docs/02-NARRATIVE-COMPILER.md` is the fallback; `docs/03-AR-TACTICAL-OVERLAY.md` is a Category 1 stretch.
- The documented MVP inputs are `STL_DATA_DIR/lol/series.csv` and `STL_DATA_DIR/lol/events_{series_id}_grid.jsonl.zst`; draft actions are `team-banned-character` and `team-picked-character`. `scripts/inspect-events.ts` confirms the expected envelope/event shape in its inspected feed. No Series State GraphQL endpoint URL or schema is documented, so the MVP should not depend on it.
- `package.json` already lists `fzstd`, `tsx`, `typescript`, and `vitest`; `tsconfig.json` targets ES2022 with `moduleResolution: "bundler"`. `scripts/smoke-test.ts`, `scripts/inspect-events.ts`, and `scripts/inspect-deep.ts` currently read and decompress entire feeds, rather than demonstrating streaming. `README.md` references `scripts/build-sandbox-index.ts`, which is not present in the supplied tree; no engine implementation is present there either.
- The configured project root contains only `.idea` metadata and the `.iml` file; the substantive repository shown in the supplied tree is its parent. Keep this workspace-path discrepancy explicit before any later file-writing task.

### Proposed specification
Create `docs/05-DIRECTION-DECISION.md` as the decision/spec artifact and add it to the documentation index in `README.md`. Keep the document to roughly two pages and include:
- Selection rationale against the four equally weighted official criteria, plus brief comparisons of the two alternatives.
- The exact local CSV and event-feed paths, required pick/ban fields, and a clear statement that GraphQL is excluded from the MVP unless its endpoint/schema is verified.
- A deterministic coach-vs-hidden-opponent loop. Derive the visible tendency profile from prior series that exclude the held-out scenario series; reveal the historical action only after the coach acts.
- An auditable consistency score based on action/role/archetype/slot similarity, described only as consistency with observed patterns—not “correctness” or optimality. State that the score is a training proxy, not a measure of match outcome.
- WebStorm 2026.3 for the TypeScript workflow, with JetBrains Air/Junie Lite shown only for work actually performed; Rider is not needed for this Category 2 choice.
- A working end-to-end demo shown in less than three minutes, and a direct differentiation statement against the three named draft organizers.
- A Phase 0 readiness gate: check Node/npm, GRID clone and `STL_DATA_DIR`, truly streaming feed decode, existing scaffold/ignore rules, WebStorm Air/Junie access, and a smoke test covering five series IDs plus three events. Note that `scripts/smoke-test.ts` does not currently satisfy the streaming requirement.

### Validation
Check the final Markdown against the requested sections, validate every path/tool claim against the supplied repository and official rules, and label unresolved dataset availability and IDE account access as unverified. No code/test execution or environment changes are part of this document-only task.

# Testing

### Document checks
- Confirm the spec recommends exactly one primary direction and justifies it against the official criteria and Category 2 scope.
- Confirm it names the local GRID file patterns and event types without inventing a GraphQL endpoint.
- Confirm the algorithm, JetBrains workflow, under-three-minute demo, differentiation, limitations, and post-approval Phase 0 gate are all covered.
- Cross-check references against `docs/00-MASTER-PLAN.md`, `docs/01-STRESS-TEST-SANDBOX.md`, `package.json`, `tsconfig.json`, and the three existing scripts. Do not run project tests or perform setup as part of this spec task.

# Delivery Steps

### ✓ Step 1: Lock the recommendation and evidence boundary
The Coach Stress-Test Sandbox is selected with a verified scope for the technical spec.

- Compare the Sandbox, Narrative Compiler, and AR Overlay against the official judging criteria and Category 2 description.
- Use the existing master plan and concept docs to establish why the Sandbox is the best balance of category fit, originality, impact, and demonstrable UX.
- Bound the MVP to documented local GRID files; exclude undocumented GraphQL dependencies and flag dataset, streaming, and tool-access validation as pending.

### ✓ Step 2: Write and validate the two-page Markdown spec
`docs/05-DIRECTION-DECISION.md` presents the recommendation and a complete, reviewable technical spec without implementing the product.

- Specify `lol/series.csv`, `events_{series_id}_grid.jsonl.zst`, draft event types, the hidden-opponent loop, held-out tendency data, and an honest consistency-score interpretation.
- Describe WebStorm/Air/Junie usage, a sub-three-minute demo, and differentiation from Fearless Draft Room, C9 DraftForge, and DraftLab.
- Add the spec to the README documentation index and include Phase 0 as a post-approval prerequisite, explicitly calling out that current scripts buffer complete feeds and the referenced index-builder script is absent.
- Verify the Markdown against the requested content and repo evidence; do not clone data, install packages, access accounts, or write feature code.

### ✓ Step 3: Recon the configured workspace
Inventory every file under the configured project root, check repository status and neighboring project contents without assuming the parent is the write target, and determine whether `../grid-starter` exists relative to the configured root.

- Record the project-root/parent-repository relationship and any pre-existing user changes.
- Do not edit application files until the correct write location is clear.

### ✓ Step 4: Inspect GRID availability and data contracts
Inspect the existing starter checkout (if present), CSV metadata, event-feed layout, and representative draft events. Verify environment/runtime and streaming support without altering or downloading the dataset.

- Distinguish observed data facts from absent, inaccessible, or unverified inputs.
- If GRID is unavailable, identify what can be safely implemented with an explicit sample-data boundary.

### ✓ Step 5: Build the Coach Stress-Test Sandbox
Implement the smallest end-to-end sample application in the configured IDE folder, using the user-selected `../data/inspect-final-state.json` fixture. Do not clone GRID or claim GRID feed support, multi-series tendencies, or held-out profile validation.

- Keep the parent repository and its pre-existing changes untouched; read the fixture without modifying it.
- Provide usable game selection, hidden historical draft-action forecasts/reveals, an auditable action-type/character score (slot is fixed and not scored), and clear single-series data limitations.

### ✓ Step 6: Verify the application
Run focused tests and a local end-to-end check appropriate to the implemented application; verify data handling, deterministic scoring, hidden-action behavior, and the explicit single-series boundary. Do not claim held-out-series validation because the selected fixture contains only one series.

- Report checks actually run and any remaining dependency on unavailable GRID data or tooling.

### ✓ Step 7: Audit Vercel compatibility and delivery boundaries
Recheck every file in the configured app folder, inspect the Vercel execution model needed for this app, review current Git changes/branch/remote, and confirm GitHub CLI authentication for `setuju`.

- Keep pre-existing parent-repository changes and data/spec artifacts out of the application commit unless explicitly required for the Vercel project.
- Identify any fixture or state-management assumptions that will fail when requests execute in separate Vercel function invocations.

### ✓ Step 8: Add Vercel deployment support
Add the minimum Vercel configuration, API entrypoint, and project-local fixture/assets needed to deploy from the configured folder.

- Preserve the hidden-action-before-forecast behavior without relying on process memory shared across serverless invocations.
- Document local/Vercel setup and any required dashboard environment configuration; retain the single-series data limitations.

### ✓ Step 9: Verify Vercel and app behavior
Run the app tests and a Vercel-compatible local/build validation, then inspect the final scoped diff and Git status.

- Verify routes, static assets, game selection, deterministic scoring, and hidden-action reveal after forecast.
- Confirm no secrets, unrelated parent changes, or unsupported GRID claims enter the deployment commit.

### ✓ Step 10: Commit and push the verified app
Stage only the configured app’s intended application, test, documentation, and Vercel files; commit and push to the authenticated `setuju/c9-fearless-sandbox` remote on the intended branch.

- Do not stage or alter unrelated parent repository changes; report exact commit and push outcome.