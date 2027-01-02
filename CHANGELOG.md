# Changelog

This changelog records shipped milestones and the current documentation reconciliation. Dates use the commit dates in the local Git history; the current reconciliation entry intentionally names the work rather than guessing its eventual commit hash.

## 2027-01-02 — replace token-gated Qodana CI

- Removed the obsolete Qodana workflow and root `qodana.yaml`, which depended on an unavailable `QODANA_TOKEN`.
- Added a self-contained root GitHub Actions workflow for pull requests, pushes to `main`, and manual dispatch with Node `26.15.1`, deterministic test suites, whitespace validation, and a blocking production-only dependency audit.
- Kept the known full dev-audit findings visible as a continue-on-error summary and documented raw-CDP Step 27 as a local/WSL 1 or Chromium-capable check.

## 2027-01-01 — documentation reconciliation

- Reconciled the route, evidence, deployment, and security documentation with the shipped `/simulator`, `/teams`, `/intel`, `/replay`, `/history`, and `/scenario` contract.
- Added a scannable Replay reading guide covering Coach/Highlights, Full ZST, the shared cursor, Blue/Red synchronization, Filter Events separation, MCP status, and Markdown/JSON exports.
- Corrected static-page privacy and methodology wording so simulator browser storage, deterministic provenance, fixed heuristic gold modeling, and measured/derived/advisory/heuristic labels are described accurately.
- Preserved the untracked upgrade plan, backup branch, local-only GRID boundary, and existing `/mcp` behavior.

## 2027-01-01 — `de49bbe`

- Added the repository-wide `CHANGELOG.md`, `ROADMAP.md`, and `HANDOFF.md` documentation set.
- Reconciled README, scaffold, process notes, route guides, static information pages, and the current 360/12 verification contract with the shipped replay and Node 26 baseline.

## 2027-01-01 — `ee85e3e`

- Restored the desktop replay event-card contract to an exact `16:9` aspect ratio for the deterministic Step 27 capture.
- Kept the mobile override intentionally stacked and updated the CSS regression assertions without changing replay data or playback state.

## 2027-01-01 — `51d6300`

- Synchronized Blue/Red replay team cards with the active replay payload and mode.
- Made the event filter flow-positioned and mobile-safe so it does not cover the progress bar or scrubber.
- Replaced the dead GRID-only/MCP status with explicit parsed, unavailable, cached, click-only, read-only, and rate-limit states.
- Enriched the Markdown tactical briefing and retained the JSON telemetry download while preserving local `.zst` handling and the existing `/mcp` contract.

## 2027-01-01 — `b0c0e1c`

- Pinned the repository runtime to Node `26.15.1` through `.nvmrc` and `package.json` engines metadata.
- Added the multi-environment Node upgrade and restart runbook in [`docs/10-NODE-RUNTIME-UPGRADE.md`](./docs/10-NODE-RUNTIME-UPGRADE.md).

## 2027-01-01 — `ee932cf`

- Added the single-route `/replay` mode switcher: **Highlights** is the default coach view and **Full ZST** exposes the complete loaded local sequence.
- Preserved one shared playback cursor across mode changes, added side/lane filters, jump-to-event markers, collapsed technical drawers, and lazy timeline rendering.
- Added the declarative slider helper and mobile glass/snap affordances used by replay, simulator, teams, intel, and history surfaces.

## 2026-12-31 — `de07125`

- Migrated replay event-card typography to DM Sans and aligned the deterministic browser verifier with the requested DM Sans, DM Mono, and Space Grotesk families.
