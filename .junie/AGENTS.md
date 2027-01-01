# AGENTS.md — c9-fearless-sandbox

Cloud9 × JetBrains Hackathon 2026, Category 2. Fearless Draft coaching platform
with GRID replay, empirical vs heuristic labeling, and deterministic CDP verification.

## Quick-start checklist (read before acting)

- [ ] Run `git status --short`. If dirty, stop and report before any change.
- [ ] Confirm `pwd` is the repo root (`git rev-parse --show-toplevel`).
- [ ] For any refactor: create a backup branch first (`backup/<task>-<timestamp>`).
- [ ] Read the failing output in full before proposing a fix. No speculative edits.
- [ ] After every task: run `npm test` and `npm run test:vercel`. Both must be green.
- [ ] Never `git push --force` to `main`. Never `git reset --hard origin/main`.

## Local commands

| Task | Command |
|---|---|
| Install | `npm install` |
| Dev server | `npm run dev` (port 4173) |
| Unit tests (360) | `npm test` |
| Vercel suite (12) | `npm run test:vercel` |
| Fixture test (TS) | `npm run test:fixture` |
| Build GRID fixture | `npm run build:fixture` |
| Step 27 visual verify | `CHROME_BIN=/usr/bin/chromium npm run verify:step27` |

Node 26.15.1 is the repository baseline. Use the explicit `tests/*.test.mjs`
glob (not `node --test tests/`); in WSL 1 select it with `source ~/.nvm/nvm.sh && nvm use 26.15.1`.

## Environment facts (do not re-discover)

- GRID data lives at `~/saturumah/grid-starter` (sibling, never committed).
- `.nvmrc` is the repository's Node 26 selector; verify the running process rather than trusting PATH.
- Chromium: `/usr/bin/chromium`. `CHROME_BIN` must be set explicitly.
- `puppeteer-core`, `playwright`, `chrome-remote-interface` are NOT installed
  and must NOT be added. `verify-step27.mjs` uses raw CDP over `node:child_process`
  + native `WebSocket` only.
- `.idea/`, `.junie/`, `.github/`, `.codex/` are intentionally tracked — they
  are JetBrains evidence the hackathon requires.
- `.vercel/` is gitignored. If it appears in `git ls-files`, remove it with
  `git rm -r --cached`.
- Keep full audit and browser logs outside the repository and redact secrets before sharing them.

## Feature development

- Small, targeted changes. No refactor beyond the task scope.
- If a requirement is ambiguous, ask before assuming. Do not invent file names.
- Preserve the `Empirical` vs `Heuristic` source labeling on every projection.
  Never present a heuristic as a measured rate.
- Any new scoring or parsing logic needs a test in `tests/` before it is accepted.

## Git workflow

- Commit messages: `type(scope): summary` (feat, fix, refactor, chore, test, docs).
- One logical change per commit. Do not bundle a refactor with a feature.
- Before any multi-step filesystem operation, create `backup/pre-<task>-<ts>`.
- If any mandatory gate fails: `git reset --hard HEAD && git clean -fd`, then report
  the exact failing command and its full output. Do not attempt inline fixes.

## Verification gate

After any change that touches `src/`, `public/`, `scripts/`, or `tests/`:

1. `npm test` → must report **360 pass, 0 fail**
2. `npm run test:vercel` → must report **12 pass, 0 fail**
3. If UI or verification touched: `CHROME_BIN=/usr/bin/chromium STEP27_REPLAY_TIMEOUT_MS=180000 STEP27_PROTOCOL_TIMEOUT_MS=120000 npm run verify:step27` → must print `STEP 27 PASSED`; retry one external WSL 1 Chromium/CDP timeout at most once and keep both logs.

Full `npm audit --audit-level=high` has 3 critical and 3 moderate dev-only Vitest/Vite findings; `npm audit --omit=dev` is clean, but the full audit is a release blocker. Any unexpected Step 27 `partial` or oracle `fail` is also a blocker.
