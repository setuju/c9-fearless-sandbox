> Historical planning prompt. The Node 20 and JetBrains Air/Junie Lite setup below predates the shipped Node `26.15.1+` contract and raw-CDP verification; consult `README.md` and `HANDOFF.md` for current instructions.

 are building for the Cloud9 × JetBrains Sky's The Limit Hackathon 2026, Category 2.

We have already ruled out building another Fearless draft organizer — Fearless Draft Room, C9 DraftForge, DraftLab, FearlessBoard, and DraftCommander already occupy that space with pool-squeeze bans, scouting dashboards, and AI briefs.

We have three differentiated directions on the table:

1. **Coach Stress-Test Sandbox** — a training environment where a coach drafts against a hidden historical opponent, and the system scores *decision consistency* rather than outcome correctness. Uses GRID LoL series data to build "same situation → real next action" indices.
2. **Cross-Series Narrative Compiler** — turns GRID event timelines into coach-readable causal narratives ("If X happens at minute Y, Z happens within 3 minutes with >70% probability"), rather than another aggregate stats dashboard.
3. **AR Tactical Overlay** — a mobile AR tool that overlays GRID VALORANT ability-cast vectors onto a physical VOD screen, using manual anchor calibration (2–3 points) and homography projection. Category 1, but solves a real coaching workflow problem.

Your first task: **Pick the direction with the highest expected score under the judging criteria, and produce a 2-page technical spec** covering:

- The exact GRID data files/endpoints it consumes (starter repo CSVs, `.jsonl.zst` event feeds, or Series State GraphQL).
- The core algorithm or interaction loop.
- The JetBrains toolchain (WebStorm vs Rider, Air/Junie usage).
- The minimum viable demo (what the 3-minute video shows).
- The differentiation statement against Fearless Draft Room / C9 DraftForge / DraftLab.

Do not write code yet. Write the spec in Markdown, then wait for approval.

## Phase 0 — Reconnaissance & Environment Setup

Before any feature implementation, perform the following checks and installations in order:

1. **Verify Node.js & npm**
   - Run `node --version` and `npm --version`.  
   - Node.js **20.18.1+** is required for JetBrains Air/Junie Lite (the `mcp-remote` proxy depends on `undici` v7, which needs the File global API added in Node 20).  
   - If the version is lower, install Node 20 LTS (e.g., via `nvm`) and re‑check.

2. **Clone the GRID starter repository**
   - The full repo is ~1.4 GB; clone it **outside** your project directory:  
     `git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../grid-starter`  
   - Set `export STL_DATA_DIR=$(pwd)/../grid-starter` so your scripts can locate the data.

3. **Install a streaming reader for `.jsonl.zst`**
   - For Node.js, install `fzstd` (pure JS) or use the `zstd` CLI.  
   - Verify you can stream one LoL series file:  
     ```bash
     npx tsx -e "import { createReadStream } from 'fs'; import { createDecompress } from 'fzstd'; … "
     ```

4. **Create the project scaffolding**
   - `package.json` with `vitest`, `tsx`, `typescript`, and types for Node.  
   - `tsconfig.json` targeting ES2022, `moduleResolution: "bundler"`.  
   - `.gitignore` excluding `../grid-starter/`, `*.zst`, `*.jsonl`, `node_modules/`.

5. **Verify JetBrains Air / Junie Lite access**
   - Open WebStorm 2026.3, go to **AI | Air | Accounts**, log in with your JetBrains Account, and select **Junie Lite Only**. Junie Lite is free with any JetBrains Account—no trial or credit card required.

6. **Run a smoke test**
   - Write a 10‑line script that reads `lol/series.csv`, prints the first 5 `series_id`s, and streams the first 3 events from one `.jsonl.zst` file.  
   - This confirms the data path and decompression work before any scoring logic is written.

Only after these steps succeed should you proceed to the feature‑specific prompts.
