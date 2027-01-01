# Reconnaissance Prompt — Phase 0

> Historical reconnaissance prompt. Its Node 20/Air setup is retained as provenance; current work must use the Node `26.15.1+` contract and raw-CDP gate documented in `README.md` and `HANDOFF.md`.

Before implementing any feature, complete these checks in order:

1. **Node.js & npm**  
   `node --version` must be ≥ 20.18.1 (required for JetBrains Air / Junie Lite mcp‑remote proxy).

2. **GRID starter**  
   Clone `https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git` into `../grid-starter` and set `export STL_DATA_DIR=$(pwd)/../grid-starter`.

3. **Streaming reader**  
   Install `fzstd` (`npm i -D fzstd`) and verify you can decompress one `.jsonl.zst` file line‑by‑line.

4. **Project scaffolding**  
   `package.json`, `tsconfig.json`, and `.gitignore` must be present (they are created by the setup script).

5. **JetBrains Air / Junie Lite**  
   In WebStorm 2026.3 go to **AI | Air | Accounts**, log in with your JetBrains Account, select **Junie Lite Only**. Junie Lite is free with any JetBrains Account—no trial or credit card.

6. **Smoke test**  
   Write a 10‑line script that reads `lol/series.csv` (first 5 series IDs) and streams the first 3 events from one `.jsonl.zst` file. Run it successfully before any scoring logic.
