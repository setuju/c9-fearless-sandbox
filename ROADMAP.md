# Roadmap

Status is anchored to the shipped replay/card baseline `ee85e3e`, the documentation baseline `de49bbe`, and the Node `26.15.1` repository contract. This is a product and operations checklist, not a promise that unimplemented ideas are already available.

Maintained references: [`README.md`](./README.md) for the route/data contract, [`CHANGELOG.md`](./CHANGELOG.md) for shipped milestones, and [`HANDOFF.md`](./HANDOFF.md) for agent takeover and protected-boundary rules.

## Near-term jury demo checklist

- [ ] Select Node `26.15.1` and verify `node -v`, `process.version`, and `npm -v` in the same shell used for the demo.
- [ ] Run `npm test`, `npm run test:vercel`, and the configured Step 27 browser command; keep full logs and report any WSL 1 retry honestly.
- [ ] Start at `/simulator`, complete a short GameMaster draft, and point out that draft, item, counter, gank, and intent outputs are **Heuristic**.
- [ ] Use `/teams` and `/intel` to show sample sizes, denominators, DIKW labels, and the difference between measured observations and coaching advisories.
- [ ] Load the synthetic sample at `/replay` to show the default Coach verdict, domino chain, action prompts, Highlights markers, scrubber, and 16:9 event card.
- [ ] If a licensed local dataset is available, show `/replay` local reconstruction and Full ZST side/lane filters; do not upload or screen-share raw GRID files.
- [ ] Open Analyst only when needed to demonstrate closed technical drawers, Blue/Red synchronization, tactical Markdown/JSON export, and the honest MCP status.
- [ ] Finish with `/scenario`, `/history`, `/story`, and the legal pages; state that historical forecast agreement is a training proxy, not match-outcome correctness.
- [ ] Confirm no `RIOT_API_KEY`, raw `.zst`, credentials, or private GRID excerpts appear in the screen capture, logs, commit, or issue.

## GitHub Actions CI

- [x] Use `.github/workflows/ci.yml` for pull requests, pushes to `main`, and manual dispatch from this repository root.
- [x] Pin the hosted test job to Node `26.15.1`, run `npm ci`, `git diff --check`, the 360-test and 12-test suites, and the production-only high-severity audit.
- [x] Keep the full audit continue-on-error with its known 3 critical / 3 moderate development-only Vitest/Vite note; keep raw-CDP Step 27 local or on a Chromium-capable runner.

## Vercel redeploy checklist

- [ ] Confirm the Vercel Root Directory is `c9-fearless-sandbox`, the framework preset is **Other**, and no parent-repository build override is active.
- [ ] After a reviewed runtime, static-page, or derived-asset change, use the provider's **Redeploy without Build Cache** action (or its approved equivalent) so an old build is not mistaken for the reviewed commit.
- [ ] Verify the resulting deployment's page, `/api/profile`, function runtime, and relevant `/mcp` behavior from redacted observations; a successful build alone is not proof that the function uses Node `26.15.1+`.
- [ ] Record the deployment URL, revision, runtime evidence, smoke results, and any unexecuted provider checks without exposing secrets or licensed GRID data.

## Post-release engineering

1. Make a separately approved dependency change for the dev-only Vitest/Vite audit findings, or record a time-boxed waiver; do not use `npm audit fix --force`.
2. Add an explicit Node 26 setup step to the owning CI/provider configuration when those manifests are introduced; verify the binary inside the actual job and deployment.
3. Reproduce and reduce WSL 1 Chromium/CDP startup flakiness without weakening the Step 27 oracle or adding a browser dependency.
4. If container or Kubernetes deployment becomes real, add reviewed Docker/build/rollout manifests in the deployment repository with immutable application-image digests and SBOM/scanning gates.
5. Add route-level browser coverage for 360–430px layouts, especially Full ZST filtering, transport safe areas, disclosure drawers, and static-page reading measure.
6. Keep the local GRID parser bounded and licensed; never turn raw archive ingestion into an upload or bundled-data feature.

## Known debt and waivers

- Full `npm audit --audit-level=high` currently reports 3 critical and 3 moderate vulnerabilities through the development-only `vitest@2.1.9` tree; `npm audit --omit=dev` reports 0. This is a release blocker until explicitly remediated or waived.
- The checkout has no Dockerfile, Kubernetes manifest, GitLab pipeline, or Node setup workflow. The runbook gives templates and audit commands, not claims that those environments were deployed.
- Local `.zst` reconstruction depends on a licensed GRID checkout, `STL_DATA_DIR`, and `zstd`; Vercel must report the feature unavailable when that local dataset is absent.
- Replay review cues and the gold logistic curve are descriptive/rule-based coaching aids. Missing feed fields are not evidence that an event did not occur, and no cue proves causation.
- `RIOT_API_KEY` remains a server-side secret. Optional Riot MCP enrichment is click-triggered, read-only, cached, rate-limited, and never required for GRID parsing.
