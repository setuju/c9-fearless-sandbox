# Node.js 26 runtime upgrade runbook

**Repository:** `c9-fearless-sandbox`<br>
**As of:** 2027-01-02<br>
**Target:** Node.js `26.15.1` or a later patched `26.x` release<br>
**Repository contract:** `.nvmrc` is `26.15.1`; `package.json` requires `>=26.15.1 <27`.

This is an operational runbook, not a deployment manifest. The repository includes a
small self-contained GitHub Actions test workflow, but it deliberately does not add
Docker, Kubernetes, or provider deployment configuration. Perform the audit for the
actual host, image, process, and provider before treating an upgrade as complete.
Keep a backup and a tested rollback path, and do not put credentials, `RIOT_API_KEY`,
deployment tokens, or secret values in command output or logs.

## 1. Audit every environment before changing it

Run the following in each local, CI, staging, and production environment. The first
three commands are mandatory evidence; `process.version` must be checked by the
Node process, not inferred from a shell prompt or package-manager label.

```bash
node -v
node -p 'process.version'
npm -v
node -p 'JSON.stringify({ version: process.version, execPath: process.execPath })'
```

For the repository checkout, record the root and search for all common runtime pins
without assuming that a file exists:

```bash
git rev-parse --show-toplevel
git status --short
git ls-files -- .nvmrc .node-version package.json package-lock.json \
  '.github/**/*.yml' '.github/**/*.yaml' '**/.gitlab-ci.yml' vercel.json
node -p 'JSON.parse(require("node:fs").readFileSync("package.json")).engines?.node ?? "(unset)"'
# This broad search catches stale prose/config pins outside manifest directories;
# exclude the lockfile because its transitive dependency engines are not app pins.
git grep -n -E 'Node(\.js)? ?2[0-4]|24\.21' -- . ':!package-lock.json' || true
# git grep omits untracked local pin files, so inspect those explicitly too.
grep -n -E 'Node(\.js)? ?2[0-4]|24\.21' .nvmrc .node-version 2>/dev/null || true
find . -maxdepth 3 -type f \( -name '.nvmrc' -o -name '.node-version' \
  -o -name 'Dockerfile*' -o -name 'docker-compose*.yml' \
  -o -name 'docker-compose*.yaml' -o -name '*.yaml' -o -name '*.yml' \) \
  -not -path './node_modules/*' -print
```

The current repository audit found `.nvmrc`, `package.json` engines metadata, the
synchronized `.junie/AGENTS.md` and `public/story-guidelines.txt` guidance, the
self-contained GitHub Actions workflow (`.github/workflows/ci.yml`), and
`vercel.json`. The active guides now state Node `26.15.1` and the measured
`360`/`12` test contracts. It found no Dockerfile, Compose file, Kubernetes
manifest, or GitLab pipeline. `vercel.json` contains rewrites and headers but no
Node runtime pin. The scaffold guide is also reconciled to Node 26.

The remaining old-major matches are historical or non-runtime context:

- `docs/process/1stPrompt.md:27-28` records the original Node 20 planning gate;
  it is a historical process note, not an application selector.
- `scripts/checksys.sh:20` and `:24` mention Node 20 LTS/20+; its legacy
  minimum-major check does allow that setup flow to continue below this repository
  contract, but it does not select the deployed application runtime. It is reported
  as tooling guidance requiring a follow-up decision, not changed in this pass.
- `docs/05-DIRECTION-DECISION.md` retains the wording that Node 20 was the
  pre-implementation readiness gate and immediately records the shipped Node 26
  contract in its addendum.

Review every result rather than treating prose as an active runtime selector. After
the user-facing correction, rerun the command above and retain the remaining
historical/tooling matches as explicit follow-up decisions.

### Running-process audit

Replacing a binary does not update a process already in memory. Identify the exact
process and executable before stopping anything. Do not copy secret-bearing command
lines into an issue or log.

```bash
pgrep -a -f '(^|/)(node|npm)( |$)|server\.mjs|verify-step27' || true
ps -eo pid,ppid,user,etime,cmd | grep -E '[n]ode|server\.mjs|verify-step27' || true

# For each approved PID, Linux only:
PID=12345
readlink "/proc/$PID/exe"
tr '\0' ' ' < "/proc/$PID/cmdline"; printf '\n'
"/proc/$PID/exe" -v
"/proc/$PID/exe" -p 'process.version'
```

On macOS or Windows, use the process manager's executable/path inspection instead
of `/proc`: `ps -axo pid,etime,command | grep -E '[n]ode|server\.mjs'`,
`pm2 describe <name>`, `systemctl status <unit>`, Task Manager, or
`Get-CimInstance Win32_Process`. The process check is not complete until the
replacement process has a new PID/start time and reports the target version.

### CI/CD audit

Search every pipeline definition and inspect the runner image, setup action, tool
cache, and install command. The repository's `.github/workflows/ci.yml` is the
application test workflow: it uses an explicit Node setup, runs the deterministic
test suites, and gates production dependencies without requiring external tokens.
For GitHub Actions, verify the actual binary in the job:

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: '26.15.1'
    cache: npm
- run: node -v && node -p 'process.version' && npm -v
- run: npm ci
```

The workflow deliberately leaves raw-CDP `verify:step27` to a local/WSL 1 or
Chromium-capable runner because this repository does not add a hosted-browser
workaround. For GitLab or another runner, audit the image and use the equivalent
explicit installation, then run the same three checks in the job. Inspect the
*deployment* job separately from tests; its image, buildpack, or provider runtime
is the binary that must be upgraded.

### Staging and production audit

For every instance, worker, cron, queue consumer, and release artifact, record:

1. host/container/platform name, region, release or image digest, and process PID;
2. `node -v`, `node -p 'process.version'`, and `npm -v` from that environment;
3. the executable path and process start time;
4. the package-manager lockfile hash and whether dependencies were installed with
   `npm ci`; and
5. the restart owner, rollback artifact, health check, and observation window.

Repeat the checks inside the running container or platform process. A shell on the
deployment host, a build image, and a running application can select different
Node binaries. Do not call a deployment upgraded until all old processes have been
drained or restarted and the new process has been observed serving traffic.

## 2. Select the release and assess compatibility

### Why `26.15.1+` is mandatory for this target

The [official Node.js advisory](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)
reports a critical V8 memory-corruption issue, **CVE-2026-143945**, when
`JSON.parse()` rejects certain deeply nested malformed input. Node 26 through
`26.15.0` is affected; the fix is in `26.15.1`. The parser can throw the expected
`SyntaxError` while leaving corrupted internal state, so wrapping parsing in
`try/catch` or relying on a framework body parser is not a mitigation. The impact
includes process crashes and a demonstrated remote-code-execution exploit against
one official `26.15.0` HTTP setup. The advisory says upgrading is the only fix.

Node 24 and Node 22 are **not affected by this particular CVE** because they use
older V8 versions. They are not the repository target: the application has selected
the Node 26 Active LTS line, and its package engine intentionally rejects other
major lines. If an environment cannot run Node 26 yet, use a supported Node 24 or
22 fallback only under an explicitly approved exception, record that it does not
meet the repository contract, and schedule migration. Do not silently relax
`package.json` engines or claim the target rollout passed.

As of this document's date, the [official Node.js Release schedule](https://github.com/nodejs/Release)
lists:

| Line | Support phase | End of life | Operational meaning |
| --- | --- | --- | --- |
| 26.x (Lithium) | **Active LTS** | 2029-04-30 | Preferred target: audited features, fixes, and security updates. Use `26.15.1+`. |
| 24.x (Krypton) | Maintenance LTS | 2028-04-30 | CVE-2026-143945-safe fallback, but mainly critical fixes/security updates and not this repository's contract. |
| 22.x (Jod) | Maintenance LTS | 2027-04-30 | CVE-2026-143945-safe older fallback with the shortest support horizon of these three. |

Dates can change; re-check the schedule before a later rollout. Do not choose an
odd-numbered/alpha line for production simply to obtain a newer V8.

### Compatibility review

This application is ESM and uses standard Node APIs. Before rollout, run the tests
and explicitly review the runtime-sensitive paths:

- `server.mjs` delegates to `src/server.mjs`; check ESM loading, `node:http`, file
  URLs, filesystem access, and the existing `RIOT_API_KEY` read path.
- `scripts/verify-step27.mjs` uses `node:child_process`, filesystem APIs, native
  `WebSocket`, and `process.execPath`; run it with the target Node binary and the
  configured Chromium path.
- Run the TypeScript scripts through the existing `tsx` dependency. Do not replace
  the project's npm workflow with pnpm, Yarn, or a new loader as part of this
  upgrade.
- Check `npm ls` for native addons, N-API modules, prebuilt binaries, and packages
  that bind to V8 internals. Rebuild only the affected package after `npm ci`; do
  not run a broad dependency update. Confirm any compiled addon ABI compatibility
  and exercise its code path in staging.

The Node 26 V8 change is security-relevant even if this application's normal input
does not appear to reach the vulnerable parser shape. Do not attempt to fix the
issue by changing `/mcp`, caching, rate limits, routing, CSP, or secret handling.
Those application boundaries remain unchanged.

## 3. Install or select Node 26.15.1

Use one approved method per host. Stop if the distribution, provider, or corporate
mirror does not publish `26.15.1+`; do not substitute an unverified binary. Every
path below ends with all three required verification commands.

### Linux: nvm (preferred for developer machines)

Run in the shell that will launch the application. The reinstall flag copies global
packages from the selected old version; it does not alter this project's lockfile.

```bash
nvm install 26.15.1 --reinstall-packages-from=current
nvm use 26.15.1
nvm alias default 26.15.1
hash -r
node -v
node -p 'process.version'
npm -v
```

Confirm `command -v node` points into the expected nvm directory. Non-interactive
systemd, CI, and cron services do not necessarily load the interactive nvm shell;
configure their explicit absolute `ExecStart`/PATH and verify the resulting
process separately.

### Linux: distribution packages

Use the current NodeSource instructions for the supported distribution and review
the setup script/repository policy before granting package-manager privileges. Do
not use an unreviewed `curl | sudo bash` pipeline. After installing, pin or hold
the approved 26.x package according to local change-control and confirm the exact
patch version; a repository labelled `26.x` may move to a later patch.

```bash
# Debian/Ubuntu: after configuring the approved NodeSource 26.x repository:
sudo apt-get update
sudo apt-get install nodejs

# RHEL/Fedora: after configuring the approved NodeSource 26.x repository:
sudo dnf makecache
sudo dnf install nodejs

node -v
node -p 'process.version'
npm -v
```

If the result is below `26.15.1`, stop and use the repository's version-selection
mechanism rather than proceeding. For immutable hosts, download the official
tarball and its matching `SHASUMS256.txt` from
<https://nodejs.org/dist/latest-v26.x/> through the approved mirror, verify the
published SHA-256 signature/checksum, install it under a versioned directory, and
put that directory first in the service PATH. Record the URL, checksum, and
installer provenance; never invent or omit a checksum.

```bash
# Fail closed: do not extract or activate anything if signature/hash validation fails.
set -euo pipefail
# Fill VERSION/ARCH from the approved release and import the official Node release
# signing keys through the organization's approved keyring procedure first.
VERSION=26.15.1
ARCH=x64
curl --fail --location --remote-name "https://nodejs.org/dist/v${VERSION}/node-v${VERSION}-linux-${ARCH}.tar.xz"
curl --fail --location --remote-name "https://nodejs.org/dist/v${VERSION}/SHASUMS256.txt"
curl --fail --location --remote-name "https://nodejs.org/dist/v${VERSION}/SHASUMS256.txt.sig"
gpg --verify SHASUMS256.txt.sig SHASUMS256.txt
grep -E "  node-v${VERSION}-linux-${ARCH}\.tar\.xz$" SHASUMS256.txt | sha256sum -c -
sudo install -d "/opt/node-v${VERSION}"
sudo tar -xJf "node-v${VERSION}-linux-${ARCH}.tar.xz" \
  --strip-components=1 -C "/opt/node-v${VERSION}"
export PATH="/opt/node-v${VERSION}/bin:$PATH"

node -v
node -p 'process.version'
npm -v
```

Do not extract or activate a failed signature or checksum result. The `PATH`
change above is for the current shell; configure an explicit path for systemd,
CI, or cron and verify the resulting process separately.

### macOS

For a developer shell, nvm is the most reproducible option. Homebrew is acceptable
when its formula is verified to provide the required patch and the service PATH is
managed explicitly.

```bash
# nvm path
nvm install 26.15.1 --reinstall-packages-from=current
nvm use 26.15.1
nvm alias default 26.15.1
hash -r
node -v
node -p 'process.version'
npm -v
```

```bash
# Homebrew path; verify the installed formula is 26.15.1 or later in 26.x.
brew update
brew list node@26 >/dev/null 2>&1 || brew install node@26
brew upgrade node@26
NODE26_PREFIX="$(brew --prefix node@26)"
export PATH="$NODE26_PREFIX/bin:$PATH"
hash -r
node -v
node -p 'process.version'
npm -v
```

If the formula was already current, `brew upgrade` may report no changes. Avoid
`brew link --overwrite --force`, which can clobber another Node selection; use the
explicit PATH above and persist it only after review. Check `command -v node`,
shell startup files, launchd services, and any IDE terminal. Homebrew and nvm can
coexist while selecting different binaries; the running service check is
authoritative.

### Windows

Use one of nvm-windows, winget, Chocolatey, or the official MSI. Corporate hosts
must use the approved package source and verify the installer signature. Open a new
PowerShell after changing PATH, and check both the selected command and the running
service.

```powershell
# nvm-windows (select the exact version if it is available in the mirror)
nvm install 26.15.1
nvm use 26.15.1
node -v
node -p 'process.version'
npm -v
```

```powershell
# Alternative package managers; confirm the resolved version before continuing.
winget install --id OpenJS.NodeJS.LTS --version 26.15.1 --exact
# or: choco install nodejs-lts --version=26.15.1 --yes

node -v
node -p 'process.version'
npm -v
```

The official MSI is an alternative when package-manager policy requires it:
download it from <https://nodejs.org/en/download>, verify the publisher/signature,
install the required `26.15.1+` patch, open a fresh PowerShell, and run the same
three checks. If a package manager resolves a different major or an older patch,
stop; do not force the project past its engine contract.

## 4. npm, cache, lockfile, and test hygiene

This repository is npm-based and has a committed lockfile. Preserve dependency
resolution while changing the runtime:

```bash
node -v
node -p 'process.version'
npm -v
npm cache verify
npm ci
git diff --check
git diff -- package.json package-lock.json
npm audit --audit-level=high
```

`npm ci` must use the existing lockfile and must not be replaced by `npm install`
for the upgrade. Review any lockfile diff immediately; a runtime change must not
silently refresh dependency versions. If npm reports only root engine metadata,
use a lockfile-only, reviewed operation and retain the smallest required metadata
diff. Never commit a lockfile rewrite caused by a different npm version without
reviewing it.

`npm cache verify` checks cache integrity; it is not a substitute for a clean
install. Remove or repair a corrupt cache only under the host's normal change
procedure. Run `npm rebuild` **only** when `npm ci` or the compatibility review
identifies a native module that needs rebuilding:

```bash
npm rebuild <identified-native-package>
npm test
npm run test:vercel
```

Do not add `puppeteer-core`, `playwright`, or `chrome-remote-interface` merely to
make the browser gate pass. The existing verifier uses raw CDP and native
`WebSocket`. Do not change the npm package manager: Corepack can be inspected with
`corepack --version`, but this project has no pnpm/Yarn migration requirement.
If a future checkout contains a `packageManager` field, use the pinned manager
only after reviewing it; do not run `corepack prepare` or enable another manager
as an incidental upgrade change.

Capture the required gates exactly, keeping full output at the stated paths:

```bash
npm test > /tmp/npm-test.log 2>&1
npm run test:vercel > /tmp/test-vercel.log 2>&1
CHROME_BIN=/usr/bin/chromium \
STEP27_REPLAY_TIMEOUT_MS=180000 \
STEP27_PROTOCOL_TIMEOUT_MS=120000 \
npm run verify:step27 > /tmp/verify-step27.log 2>&1

tail -n 40 /tmp/npm-test.log
tail -n 40 /tmp/test-vercel.log
tail -n 80 /tmp/verify-step27.log
```

Record the actual pass/fail totals from the logs, not a copied historical count.
The current browser oracle checks DM Sans, DM Mono, and Space Grotesk and must print
`STEP 27 PASSED`; any unexpected partial or failure blocks rollout. A WSL 1
Chromium/CDP startup timeout may be retried once as external infrastructure, but
the first log and the retry result must both be reported.
If a mandatory command fails, preserve the complete relevant log, classify the
cause as runtime/dependency/application/infrastructure, stop the rollout, and do
not use an inline workaround or a skip flag.

## 5. Containers, Kubernetes, and Vercel

### Containers

This checkout has no container manifest. If an approved deployment uses a
Dockerfile elsewhere, pin the base image by a digest obtained from the trusted
registry; do not copy a made-up digest. The following is a template, not a file to
add here:

```dockerfile
ARG NODE_IMAGE
FROM ${NODE_IMAGE}
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
# Copy only application sources; this avoids copying .env/.env.local secrets.
COPY server.mjs ./
COPY src ./src
COPY public ./public
COPY api ./api
USER node
CMD ["node", "server.mjs"]
```

Do not replace those explicit `COPY` instructions with `COPY . .` unless the
approved build context first contains a reviewed `.dockerignore` that excludes at
least `.env*`, `node_modules`, `.git`, `.vercel`, and `artifacts`. Docker does not
read `.gitignore`; inject `RIOT_API_KEY` only at runtime through the orchestrator's
secret store. This repository has no Dockerfile or `.dockerignore`, so this
template must not be copied here as an unreviewed infrastructure change.

Resolve and review the digest first, then build with an exact Node 26.15.1 image
(or a later approved 26.x patch):

```bash
docker pull node:26.15.1-slim
docker image inspect node:26.15.1-slim --format '{{index .RepoDigests 0}}'
# Set NODE_IMAGE to the reviewed output, for example node:26.15.1-slim@sha256:<reviewed-digest>.
export NODE_IMAGE='node:26.15.1-slim@sha256:<reviewed-digest>'
docker build --pull --no-cache --build-arg NODE_IMAGE="$NODE_IMAGE" -t c9-fearless-sandbox:node26 .
docker run --rm --entrypoint node c9-fearless-sandbox:node26 -v
docker run --rm --entrypoint node c9-fearless-sandbox:node26 -p 'process.version'
docker run --rm --entrypoint npm c9-fearless-sandbox:node26 -v
```

Replace `slim` with `alpine` only after checking native-module compatibility;
musl versus glibc can change prebuilt-addon behavior. Run the application smoke
test in a disposable container, then scan the immutable image with the approved
versions of Trivy or Docker Scout, for example:

```bash
trivy image --severity HIGH,CRITICAL "$NODE_IMAGE"
trivy image --severity HIGH,CRITICAL c9-fearless-sandbox:node26
docker scout cves "$NODE_IMAGE"
```

Do not run Docker commands on WSL 1 when no Docker daemon is available. Record
those steps as unexecuted and validate them on a supported Linux/macOS/Windows
host with a working daemon instead of installing unrelated tooling in WSL 1.

### Kubernetes

Kubernetes is not configured in this repository. In the approved deployment
repository, first push the *built application image* and resolve its own reviewed
digest. Do not use the base `NODE_IMAGE` digest below: that image contains Node
but no application code. Apply the application digest through the normal change
process and use a rolling or canary strategy. Do not use a mutable `latest` tag.
Scan the application image as well as its base image, then verify the binary from
a live pod, not only from the image build:

```bash
export REGISTRY_IMAGE='<registry>/c9-fearless-sandbox'
docker tag c9-fearless-sandbox:node26 "$REGISTRY_IMAGE:node26"
docker push "$REGISTRY_IMAGE:node26"
docker image inspect "$REGISTRY_IMAGE:node26" --format '{{index .RepoDigests 0}}'
# Set this only to the reviewed digest printed by the previous command.
export APP_IMAGE="$REGISTRY_IMAGE@sha256:<reviewed-app-digest>"
trivy image --severity HIGH,CRITICAL "$APP_IMAGE"
kubectl -n <namespace> set image deployment/<deployment> <container>="$APP_IMAGE"
kubectl -n <namespace> rollout status deployment/<deployment> --timeout=10m
kubectl -n <namespace> get pods -l app=<label> -o wide
kubectl -n <namespace> exec deploy/<deployment> -- node -v
kubectl -n <namespace> exec deploy/<deployment> -- node -p 'process.version'
kubectl -n <namespace> exec deploy/<deployment> -- npm -v
kubectl -n <namespace> rollout history deployment/<deployment>
```

Prefer a canary or controlled `maxUnavailable`/`maxSurge` rollout, observe error
rate, latency, restarts, readiness, queue depth, and logs, then continue only when
the canary is healthy. For rollback, use the previously approved immutable image
and `kubectl rollout undo` under the incident/change procedure; verify the rollback
process version and health rather than assuming it succeeded.

### Vercel

The current `vercel.json` has no runtime pin. Vercel supports Node 26.x, 24.x, and
22.x, with patch releases managed automatically; the patch can differ between a
build and a function runtime. Per [Vercel's Node.js version documentation](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions),
a valid `package.json` `engines.node` range overrides the Project Settings value
and selects its supported major. Therefore this repository's
`>=26.15.1 <27` range selects Node 26.x on Vercel, but cannot pin the exact patch.
The provider setting does not change the local runtime contract.

In the Vercel dashboard (or the approved Vercel CLI), audit **Project Settings →
Node.js Version**, Root Directory, framework/build/install overrides, and the
deployment's build/runtime logs. Do not change rewrites, CSP, headers, or routing
to work around a runtime setting. If Node 26 is unavailable for this project,
stop and obtain provider approval or an explicit exception; do not switch to 24 or
22 and claim the repository contract is satisfied, and do not edit `vercel.json`
speculatively.

After selecting the supported provider setting, redeploy from the reviewed commit
and inspect the deployment without printing environment values:

```bash
vercel --version
vercel inspect <deployment-url>
# Use the dashboard deployment logs to confirm the selected Node runtime.
curl --fail --silent --show-error --location <deployment-url>/
curl --fail --silent --show-error --location <deployment-url>/api/profile
```

When a reviewed runtime, static-page, or derived-asset change must replace an
earlier deployment, use the provider's **Redeploy without Build Cache** action (or
the approved equivalent) before comparing results. This avoids treating stale
build output as evidence for the reviewed commit; it does not replace function
runtime, route, or `/mcp` smoke checks.

Verify the **function runtime** (not only the build runtime) through provider-
supported function logs or an authenticated provider diagnostic, and require
`process.version` to be `v26.15.1` or a later `26.x` patch. This is a mandatory
deployment check because Vercel may use a different patch for builds and
functions. Do not add a public version endpoint: this application has no such
endpoint, and exposing runtime details is unnecessary. For a local in-process
diagnostic only:

```bash
node -e 'console.log(JSON.stringify({ version: process.version, execPath: process.execPath }))'
```

The `/mcp` server-side authorization, cache, rate limit, and `RIOT_API_KEY`
semantics are not deployment knobs. Smoke-test them without logging the key or
changing their behavior.

## 6. Restart, verify, rollback, and monitor

### Restart long-lived processes

Restart is part of the security fix. Restart the local server, web workers, queue
consumers, scheduled jobs, PM2 processes, systemd units, containers, Kubernetes
pods, and provider deployment; installing Node without restarting leaves the old
vulnerable binary in memory.

Examples (use the actual approved names and graceful-drain settings):

```bash
# PM2: reload workers gracefully, then refresh PM2's daemon if required by policy.
pm2 reload <app-or-ecosystem> --update-env
pm2 update
pm2 status
pm2 describe <app-name>

# systemd: restart, then inspect the new PID and journal without exposing secrets.
sudo systemctl restart <unit>
systemctl is-active <unit>
systemctl status <unit> --no-pager
systemctl show <unit> -p MainPID -p ExecStart

# Local server: first confirm the old process has released the port, then start
# with the selected Node and verify the live PID's executable rather than the
# shell's Node selection.
PORT=4173
if ! command -v ss >/dev/null 2>&1; then
  echo "ss is required to verify that port $PORT is free" >&2
  exit 1
fi
if ss -ltn "sport = :$PORT" | grep -q LISTEN; then
  echo "port $PORT is already listening; stop the old process before restarting" >&2
  exit 1
fi
PORT=4173 node server.mjs > /tmp/c9-server.log 2>&1 &
SERVER_PID=$!
cleanup() {
  if kill -0 "$SERVER_PID" 2>/dev/null; then
    kill -TERM "$SERVER_PID"
    wait "$SERVER_PID" || test "$?" -eq 143
  fi
}
trap cleanup EXIT
ready=0
for attempt in $(seq 1 60); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "server exited before readiness" >&2
    exit 1
  fi
  if curl --fail --silent --show-error http://127.0.0.1:4173/ > /dev/null; then
    ready=1
    break
  fi
  sleep 0.5
done
test "$ready" -eq 1
readlink "/proc/$SERVER_PID/exe"
"/proc/$SERVER_PID/exe" -v
"/proc/$SERVER_PID/exe" -p 'process.version'
kill -TERM "$SERVER_PID"
wait "$SERVER_PID" || test "$?" -eq 143
trap - EXIT
```

For PM2/systemd or a queue platform, confirm a new PID/start time and the
executable's `process.version` after reload. For a rolling deployment, drain old
workers before terminating them; for a single-instance service, schedule a
maintenance window or use a compatible supervisor to avoid dropping traffic.

### Post-restart verification

At minimum, repeat the mandatory checks in the actual process environment:

```bash
node -v
node -p 'process.version'
npm -v
npm test
npm run test:vercel
CHROME_BIN=/usr/bin/chromium \
STEP27_REPLAY_TIMEOUT_MS=180000 \
STEP27_PROTOCOL_TIMEOUT_MS=120000 \
npm run verify:step27
```

Smoke-test `/`, `/history`, `/replay`, the existing API health/profile paths, and
the authorized/unauthorized `/mcp` cases in staging. Confirm cache behavior,
rate-limit behavior, and `RIOT_API_KEY` handling from redacted observations only.
Do not make application changes to produce a version response. An old PID,
container digest, or provider deployment is a failed restart verification even if
the new shell reports Node 26.

### Rollback

Before rollout, identify the previous approved Node binary/image, lockfile, release
artifact, and process configuration. Roll back the complete release artifact (not
just the executable) if tests, native modules, latency, crashes, or smoke checks
regress. Keep the CVE risk explicit: Node 24/22 are not affected by this specific
advisory, but using them is an exception to this repository's Node 26 contract.
After rollback, repeat the process-version and health checks and record the reason,
time, owner, and next remediation; never silently leave a mixed-version fleet.

### Ongoing monitoring

- Subscribe to the [Node.js security policy](https://nodejs.org/en/security/) and
  the low-volume [`nodejs-sec` mailing list](https://groups.google.com/forum/#!forum/nodejs-sec).
- Review the Node.js release schedule and security releases on every planned
  runtime update; update `.nvmrc`, engines, and this runbook together when the
  contract changes.
- Enable Dependabot or Renovate for npm and Node/container update proposals in the
  owning repository. This checkout has no such bot configuration; do not invent
  one as part of this runbook.
- Generate and retain an SBOM in the release pipeline, using the approved tool
  and artifact store. npm's built-in option is suitable for a reviewable npm SBOM:

  ```bash
  npm sbom --sbom-format=cyclonedx > /tmp/c9-fearless-sandbox-sbom.json
  ```

  Do not commit generated SBOMs or logs containing credentials without policy
  review.
- Re-run `npm audit --audit-level=high`, image scans, and live-process version
  checks on every release and after an emergency restart.

## Audit and rollout record

Attach the following to the change or incident record. Keep the full logs in the
approved restricted location and put only redacted paths/results in the ticket.

```text
Audit date/time (UTC):
Environment/region:
Node v / process.version / npm v:
Executable path and PID/start time:
Repository/image/deployment revision:
Lockfile hash:
Install command and result:
npm cache verify result:
npm audit result:
Test command results (pass/fail counts):
Step 27 result:
Restart command and replacement PID:
Post-restart process.version:
Smoke-test result:
Rollback artifact and owner:
Unexecuted provider/container/Kubernetes steps and reason:
```

### Current repository audit facts

These are facts from the repository audit, not a claim that every deployment has
already been upgraded:

- The controlled local shell selected Node `v26.15.1` and npm `11.21.3`; a shell
  that resolves a system Node must not be used to claim a Node 26 rollout.
- `.nvmrc` is `26.15.1`; `package.json` and the root lock metadata require
  `>=26.15.1 <27`.
- `.github/workflows/ci.yml` is the self-contained CI workflow; it pins Node
  `26.15.1`, runs the 360/12 test suites, and blocks on the production-only
  high-severity audit. Its full dev audit is continue-on-error with the known
  3-critical/3-moderate Vitest/Vite note.
- No Docker, Kubernetes, GitLab, or provider-specific Node setup manifest exists
  in this checkout; the GitHub Actions setup is intentionally repository-local.
- `vercel.json` has no Node runtime pin; provider availability and dashboard
  settings remain to be verified for the connected project. Its valid engines
  range selects Vercel's Node 26.x major, but the function patch is provider-
  managed and must be checked in function runtime logs.
- The remaining repo-wide old-major matches are classified above as historical
  process/tooling context; active README, scaffold, agent-guide, Story mirror, and
  How to Use copy all state Node `26.15.1+` on 26.x.
- The current test contract is `npm test`: 360 pass, 0 fail, and
  `npm run test:vercel`: 12 pass, 0 fail. Capture fresh logs after any source,
  public, script, or test change; do not treat these counts as a substitute for
  executing the commands.
- The latest controlled full audit found 3 critical and 3 moderate development-only
  Vitest/Vite findings; `npm audit --omit=dev --audit-level=high` found 0. No forced
  remediation was applied, so the full audit remains a release blocker.
- The replay baseline `ee85e3e` restores the desktop event-card ratio to 16:9;
  verification must retain the exact capture dimensions and oracle output. The
  subsequent `de49bbe` pass reconciled the repository and route documentation.
- The intentionally untracked `.junie/plans/upgrade-node-runtime-26.md` and the
  `backup/pre-doc-reconciliation-20270101-1044` safety branch are preserved. No
  protected file, `.env.local`, secret, `/mcp` behavior, or `RIOT_API_KEY` handling
  is changed by this runbook.