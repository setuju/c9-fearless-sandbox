#!/bin/bash
# ============================================================
# C9 × JetBrains Hackathon 2026 — Environment & Repo Setup
# ============================================================
set +e   # do NOT abort on error

PROJECT_DIR="$HOME/saturumah/cloud9-project"
GRID_DIR="$HOME/saturumah/grid-starter"
REPO_NAME="c9-fearless-sandbox"          # suggested repo name
REPO_DESC="Coach Stress-Test Sandbox for Fearless Draft — Cloud9 x JetBrains Hackathon 2026"

echo "==> Moving into project directory: $PROJECT_DIR"
cd "$PROJECT_DIR" || { echo "Project directory not found."; }

# ------------------------------------------------------------
# 1. Check Node.js version (>= 20)
# ------------------------------------------------------------
NODE_VER=$(node --version 2>/dev/null | sed 's/v//')
if [ -z "$NODE_VER" ]; then
  echo "⚠️  Node.js not found. Please install Node 20 LTS."
else
  MAJOR=$(echo "$NODE_VER" | cut -d. -f1)
  if [ "$MAJOR" -lt 20 ]; then
    echo "⚠️  Node.js $NODE_VER detected; Node 20+ recommended for JetBrains Air/Junie Lite."
  else
    echo "✅ Node.js $NODE_VER – OK."
  fi
fi

# ------------------------------------------------------------
# 2. Clone GRID starter (outside the repo)
# ------------------------------------------------------------
if [ ! -d "$GRID_DIR" ]; then
  echo "==> Cloning GRID starter into $GRID_DIR ..."
  git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git "$GRID_DIR" || echo "⚠️  Clone failed; check network."
else
  echo "✅ GRID starter already present at $GRID_DIR."
fi

# ------------------------------------------------------------
# 3. Create package.json (if missing)
# ------------------------------------------------------------
if [ ! -f package.json ]; then
  echo "==> Creating package.json ..."
  cat > package.json <<'PKG'
{
  "name": "c9-fearless-sandbox",
  "version": "0.1.0",
  "description": "Coach Stress-Test Sandbox for Fearless Draft — Cloud9 x JetBrains Hackathon 2026",
  "license": "MIT",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "sandbox-index": "tsx scripts/build-sandbox-index.ts"
  },
  "dependencies": {},
  "devDependencies": {
    "@types/node": "^22.10.0",
    "fzstd": "^0.1.1",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vitest": "^2.1.0"
  }
}
PKG
else
  echo "✅ package.json already exists."
fi

# ------------------------------------------------------------
# 4. Create tsconfig.json (if missing)
# ------------------------------------------------------------
if [ ! -f tsconfig.json ]; then
  echo "==> Creating tsconfig.json ..."
  cat > tsconfig.json <<'TSC'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "outDir": "dist",
    "rootDir": ".",
    "types": ["node"]
  },
  "include": ["src/**/*", "scripts/**/*"]
}
TSC
else
  echo "✅ tsconfig.json already exists."
fi

# ------------------------------------------------------------
# 5. Create .gitignore (if missing)
# ------------------------------------------------------------
if [ ! -f .gitignore ]; then
  echo "==> Creating .gitignore ..."
  cat > .gitignore <<'GIT'
node_modules/
dist/
.vite/
*.zst
*.jsonl
*.parquet
*.sqlite
*.duckdb
grid-starter/
# keep .idea, .junie, .air intentionally
GIT
else
  echo "✅ .gitignore already exists."
fi

# ------------------------------------------------------------
# 6. Create recon-prompt.md (if missing)
# ------------------------------------------------------------
if [ ! -f recon-prompt.md ]; then
  echo "==> Creating recon-prompt.md ..."
  cat > recon-prompt.md <<'RECON'
# Reconnaissance Prompt — Phase 0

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
RECON
else
  echo "✅ recon-prompt.md already exists."
fi

# ------------------------------------------------------------
# 7. Install npm dependencies
# ------------------------------------------------------------
echo "==> Installing npm dependencies ..."
npm install 2>&1 | tail -n 5   # show only last lines

# ------------------------------------------------------------
# 8. Git init, commit, create private GitHub repo, push
# ------------------------------------------------------------
if [ ! -d .git ]; then
  echo "==> Initialising git repository ..."
  git init
  git add .
  git commit -m "Initial commit: C9 Fearless Sandbox scaffolding, docs, recon prompt"
else
  echo "✅ Git repository already initialised."
fi

# Check if remote 'origin' exists; if not, create private repo
if ! git remote get-url origin >/dev/null 2>&1; then
  echo "==> Creating private GitHub repo '$REPO_NAME' ..."
  gh repo create "$REPO_NAME" --private --description "$REPO_DESC" --source=. --remote=origin --push 2>&1 || \
    echo "⚠️  Repo creation failed. You can create it manually later: gh repo create $REPO_NAME --private --source=. --remote=origin --push"
else
  echo "✅ Remote 'origin' already exists. Pushing latest commit ..."
  git push -u origin main 2>/dev/null || git push -u origin master 2>/dev/null || echo "⚠️  Push failed; check branch name."
fi

echo ""
echo "============================================================"
echo "✅ Setup complete."
echo "   Repo name : $REPO_NAME"
echo "   Repo desc : $REPO_DESC"
echo "   GRID data : $GRID_DIR"
echo "   Project   : $PROJECT_DIR"
echo "============================================================"
