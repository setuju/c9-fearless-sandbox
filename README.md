# C9 × JetBrains Hackathon 2026 — Build Repository

This repository contains the specifications, data pipeline plans, and implementation scaffolding for our **Category 2** submission to the [Cloud9 × JetBrains: Sky's The Limit Hackathon 2026](https://cloud9.devpost.com/).

## Quick Start

1. Clone the official GRID starter **next to this repo**:
   ```bash
   git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../grid-starter
   export STL_DATA_DIR=$(pwd)/../grid-starter
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build the sandbox index (sample of 50 series):
   ```bash
   npx tsx scripts/build-sandbox-index.ts --max-series 50
   ```

4. Run tests:
   ```bash
   npx vitest run
   ```

## Documentation Index

| File | Description |
|---|---|
| `docs/00-MASTER-PLAN.md` | Overall strategy and data rules |
| `docs/01-STRESS-TEST-SANDBOX.md` | **Primary direction** — coach training environment |
| `docs/02-NARRATIVE-COMPILER.md` | Fallback — causal rule mining from timelines |
| `docs/03-AR-TACTICAL-OVERLAY.md` | Category 1 stretch — AR telemetry overlay |
| `docs/04-ALT-PLAYER-STATE-VULNERABILITY.md` | Low-effort fallback module |
| `docs/05-DIRECTION-DECISION.md` | **Decision and MVP spec** — Coach Stress-Test Sandbox |

## JetBrains Evidence

- `.idea/` — WebStorm project configuration
- `.junie/` — Junie agent session logs and guidelines
- `.air/` — JetBrains Air session artifacts (if used)

## License

MIT — see `LICENSE` at the repository root.

## Data License

The GRID starter data is licensed only for hackathon use. No raw `.zst`, `.jsonl`, or `.parquet` files are committed to this repository.
