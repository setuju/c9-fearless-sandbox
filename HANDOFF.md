# AI Agent Handoff — C9 Coach Lab

This handoff is for Junie, AGY, and other coding assistants taking over the repository. The reconciliation started from `de49bbe6b4dcd277e1fd0a4c428d892344c0bc8b` (`docs: reconcile repository and route documentation`), on top of the replay/card baseline `ee85e3e`; always run `git log -1 --oneline` and `git status --short` before assuming the checkout is unchanged.

## Repository state and ownership

- Branch: `main`; the intended remote is `origin` at `https://github.com/setuju/c9-fearless-sandbox.git`.
- Runtime contract: Node `26.15.1` or later patched `26.x`, selected by `.nvmrc` and enforced by `package.json` engines metadata. The known verified npm version is `11.21.3`.
- Current test contract: `npm test` has 360 tests and `npm run test:vercel` has 12 tests. Counts are maintained in `.junie/AGENTS.md` and mirrored byte-for-byte in `public/story-guidelines.txt`.
- The open untracked scratch plan `.junie/plans/upgrade-node-runtime-26.md` is intentionally preserved. Do not stage, delete, reset, or clean it unless its owner explicitly asks.
- A safety branch `backup/pre-doc-reconciliation-20270101-1044` was created before this documentation pass. Do not delete it as cleanup.

The documentation index is [`README.md`](./README.md) for the maintained route and data contract, [`CHANGELOG.md`](./CHANGELOG.md) for shipped milestones, [`ROADMAP.md`](./ROADMAP.md) for demo and deployment follow-ups, [`SCAFFOLD-README.md`](./SCAFFOLD-README.md) for the original entry point, and [`docs/10-NODE-RUNTIME-UPGRADE.md`](./docs/10-NODE-RUNTIME-UPGRADE.md) for the runtime runbook.

The self-contained GitHub Actions workflow is [`.github/workflows/ci.yml`](./.github/workflows/ci.yml). It uses Node `26.15.1` and runs the deterministic tests plus the production-only audit on pull requests, pushes to `main`, and manual dispatch; the full dev audit is explicitly non-blocking and summarized in the job output.

## Protected boundaries

Do not modify `.junie/plans/replay-collapse-*.md`, `pack_repo.py`, or `.env.local`. Do not commit raw GRID archives, `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, generated replay artifacts, credentials, access tokens, or `RIOT_API_KEY`. Do not commit or push unrelated dirty work; stage exact intended paths and inspect the staged names.

The `/mcp` server contract is fixed: optional Riot lookups are user-clicked, read-only, server-cached, rate-limited, and honor `Retry-After`. The key stays server-side. Do not make enrichment automatic, expose request headers, weaken authorization, change cache TTLs, or bypass the cooldown.

GRID processing is local-first. Browser uploads are decoded in browser memory and are labeled unverified. Server reconstruction reads a licensed local checkout through `STL_DATA_DIR` and `zstd`; raw feeds are neither uploaded nor bundled. Missing wave state, TP, lane data, objective timers, purchase timing, or winner metadata must remain explicitly unavailable.

## Route truth

- `/simulator`: 20-action freeform GameMaster/Manual Draftpick; projections are heuristic.
- `/teams`: sample-bounded team and player intelligence with observed/derived rates and heuristic comfort/role tags.
- `/intel`: Team, Player, and Overview & Lineage tabs over the derived local Intel dataset.
- `/replay`: synthetic sample, browser-local upload, or configured local game. Coach is the default presentation; Highlights and Full ZST share one playback cursor. Analyst reveals technical details, filters, JSON, and exports on demand.
- `/history` and `/scenario`: the eight-series Karmine Corp profile and held-out Team Vitality forecast/debrief.
- `/story` and `/methodology`: evidence-bounded workflow and methodology pages. `/how-to-use`, `/license`, `/privacy`, `/terms`, `/credits`, and `/contact` are static information pages with the shared shell.

## Verification commands

Use the nvm selection in every WSL 1 shell:

```bash
source ~/.nvm/nvm.sh
nvm use 26.15.1
node -v
node -p 'process.version'
npm -v
npm ci
npm test > /tmp/npm-test.log 2>&1
npm run test:vercel > /tmp/test-vercel.log 2>&1
CHROME_BIN=/usr/bin/chromium \
STEP27_REPLAY_TIMEOUT_MS=180000 \
STEP27_PROTOCOL_TIMEOUT_MS=120000 \
npm run verify:step27 > /tmp/verify-step27.log 2>&1
git diff --check
git status --short
```

The Step 27 verifier uses raw CDP and native `WebSocket`; do not add `puppeteer-core`, Playwright, or `chrome-remote-interface`. WSL 1 can fail during Chromium/CDP startup with an external timeout. Retry the browser command at most once, preserve the first log, and report both results. A retry is evidence only if the oracle has no unexpected partial/fail result and prints `STEP 27 PASSED`.

The full audit is intentionally visible: `npm audit --omit=dev --audit-level=high` is clean, while `npm audit --audit-level=high` currently finds 3 critical and 3 moderate dev-only Vitest/Vite findings. Do not silently force-upgrade dependencies; make that a separately reviewed change or record an explicit waiver.

For a Vercel release, verify the app root and framework settings, then use the provider's **Redeploy without Build Cache** action (or an approved equivalent) after reviewing the commit. Confirm the function runtime separately; `vercel.json` does not pin the exact Node patch, and no provider deployment is implied by a local test pass.

## Do / do not

**Do** read the relevant tests before changing route copy, preserve empirical versus heuristic labels, keep raw technical details in closed drawers, use the existing playback controller, update both agent-guide mirrors, and report exact status/log outcomes.

**Do not** rewrite replay payloads, duplicate `createReplayPlayback`, infer missing telemetry, claim a heuristic as a measured rate, expose secrets, bundle licensed GRID data, alter `/mcp`, weaken the browser oracle, or run destructive Git cleanup on the untracked plan or another user's changes.
