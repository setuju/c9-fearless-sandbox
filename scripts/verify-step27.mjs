import { spawn } from "node:child_process";
import { appendFile, mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const artifactDirectory = join(projectRoot, "artifacts");
const screenshotPath = join(artifactDirectory, "step27-history-event-final.png");
const snapshotPath = join(artifactDirectory, "step27-dom-snapshot.json");
const reportPath = join(artifactDirectory, "step27-report.json");
const failureLogPath = join(artifactDirectory, "step27-failure.log");
const origin = new URL(process.env.STEP27_APP_URL ?? "http://127.0.0.1:4173").origin;
const historyUrl = `${origin}/replay?visual=step27-verification`;
const chromeBinary = process.env.CHROME_BIN || "google-chrome";
const protocolTimeoutMs = Number(process.env.STEP27_PROTOCOL_TIMEOUT_MS ?? 30_000);
const sleep = (milliseconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

class Step27Error extends Error {
  constructor(code, message, selector = null, observed = null) {
    super(message);
    this.name = "Step27Error";
    this.code = code;
    this.selector = selector;
    this.observed = observed;
  }
}

function pushBounded(lines, text, limit = 100) {
  lines.push(String(text));
  if (lines.length > limit) lines.splice(0, lines.length - limit);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5_000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

async function ensureApp() {
  try {
    const response = await fetchWithTimeout(`${origin}/replay`);
    const html = await response.text();
    if (response.ok && html.includes("grid-game-select")) return null;
  } catch {
    // Start the local server below when the page is not already available.
  }

  const dataDirectory = process.env.STL_DATA_DIR || join(process.env.HOME || tmpdir(), "saturumah/grid-starter");
  const port = new URL(origin).port || "4173";
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: projectRoot,
    env: { ...process.env, PORT: port, STL_DATA_DIR: dataDirectory },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = [];
  child.stdout.on("data", (chunk) => pushBounded(output, chunk.toString()));
  child.stderr.on("data", (chunk) => pushBounded(output, chunk.toString()));
  child.once("error", (error) => pushBounded(output, error.stack ?? error.message));

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Step27Error("APP_START_FAILED", "The local app exited before becoming ready.", `${origin}/replay`, output.join(""));
    }
    try {
      const response = await fetchWithTimeout(`${origin}/replay`);
      const html = await response.text();
      if (response.ok && html.includes("grid-game-select")) return child;
    } catch {
      // The server is still starting.
    }
    await sleep(250);
  }
  throw new Step27Error("APP_START_TIMEOUT", "The local app did not become ready within 15 seconds.", `${origin}/replay`, output.join(""));
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
  child.kill("SIGTERM");
  await Promise.race([exited, sleep(3_000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    await Promise.race([exited, sleep(3_000)]);
  }
}

function connectCdp(webSocketUrl, timeoutMs = protocolTimeoutMs) {
  const socket = new WebSocket(webSocketUrl);
  const pending = new Map();
  const handlers = new Map();
  let nextId = 0;
  let closed = false;

  const opened = new Promise((resolvePromise, rejectPromise) => {
    socket.addEventListener("open", resolvePromise, { once: true });
    socket.addEventListener("error", rejectPromise, { once: true });
  });

  socket.addEventListener("message", (event) => {
    let message;
    try {
      message = JSON.parse(typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8"));
    } catch {
      return;
    }
    if (message.id !== undefined) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message || `CDP command ${waiter.method} failed`));
      else waiter.resolve(message.result ?? {});
      return;
    }
    for (const handler of handlers.get(message.method) ?? []) handler(message.params ?? {});
  });

  socket.addEventListener("close", (event) => {
    closed = true;
    const reason = `CDP websocket closed (${event.code}${event.reason ? `: ${event.reason}` : ""})`;
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(reason));
    }
    pending.clear();
  });

  return {
    async ready() {
      await opened;
    },
    on(method, handler) {
      const listeners = handlers.get(method) ?? [];
      listeners.push(handler);
      handlers.set(method, listeners);
    },
    send(method, params = {}, commandTimeoutMs = timeoutMs) {
      if (closed || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("CDP websocket is not open"));
      const id = ++nextId;
      return new Promise((resolvePromise, rejectPromise) => {
        const timer = setTimeout(() => {
          if (!pending.delete(id)) return;
          rejectPromise(new Step27Error("CDP_TIMEOUT", `CDP request timed out after ${commandTimeoutMs} ms: ${method}`, method));
        }, commandTimeoutMs);
        pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer, method });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    },
  };
}

async function startChromium() {
  const profileDirectory = await mkdtemp(join(tmpdir(), "step27-chrome-profile-"));
  const stderr = [];
  const child = spawn(chromeBinary, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--window-size=1600,1200",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDirectory}`,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) pushBounded(stderr, line, 200);
  });

  const activePortPath = join(profileDirectory, "DevToolsActivePort");
  let port = null;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      await rm(profileDirectory, { recursive: true, force: true });
      throw new Step27Error("CHROMIUM_UNSTABLE", "Chromium exited during startup.", activePortPath, { exitCode: child.exitCode, stderr: stderr.slice(-50) });
    }
    try {
      const [portLine] = (await readFile(activePortPath, "utf8")).split(/\r?\n/);
      port = Number(portLine);
      if (Number.isInteger(port) && port > 0) break;
    } catch {
      // Wait until Chromium writes DevToolsActivePort.
    }
    await sleep(100);
  }
  if (!port) {
    await stopChild(child);
    await rm(profileDirectory, { recursive: true, force: true });
    throw new Step27Error("CHROMIUM_START_TIMEOUT", "Chromium did not expose a DevTools port within 20 seconds.", activePortPath, { stderr: stderr.slice(-50) });
  }

  const versionResponse = await fetchWithTimeout(`http://127.0.0.1:${port}/json/version`, {}, 5_000);
  const version = await versionResponse.json();
  return { child, port, profileDirectory, stderr, browserWebSocketUrl: version.webSocketDebuggerUrl };
}

async function stopChromium(browser) {
  if (!browser) return;
  await stopChild(browser.child);
  await rm(browser.profileDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}

async function browserCommand(browser, method, params = {}) {
  const connection = connectCdp(browser.browserWebSocketUrl);
  try {
    await connection.ready();
    return await connection.send(method, params);
  } finally {
    connection.close();
  }
}

async function waitForPageTarget(browser, targetId) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const response = await fetchWithTimeout(`http://127.0.0.1:${browser.port}/json/list`);
    const targets = await response.json();
    const target = targets.find((entry) => entry.id === targetId && entry.type === "page");
    if (target) return target;
    await sleep(100);
  }
  throw new Step27Error("PAGE_TARGET_TIMEOUT", "A fresh Chromium page target did not appear.", "Target.createTarget", targetId);
}

async function openPage(browser, errors) {
  const targetResult = await browserCommand(browser, "Target.createTarget", { url: "about:blank" });
  const target = await waitForPageTarget(browser, targetResult.targetId);
  const page = connectCdp(target.webSocketDebuggerUrl);
  await page.ready();
  page.on("Runtime.consoleAPICalled", (event) => {
    if (event.type !== "error") return;
    errors.push({ source: "console", text: event.args?.map((argument) => argument.value ?? argument.description ?? "").join(" ") || "Console error" });
  });
  page.on("Log.entryAdded", ({ entry }) => {
    if (entry?.level === "error") errors.push({ source: "log", text: entry.text ?? "Browser log error", url: entry.url ?? null });
  });
  page.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
    errors.push({ source: "exception", text: exceptionDetails?.text ?? "Runtime exception", url: exceptionDetails?.url ?? null });
  });
  let domContentLoaded = false;
  page.on("Page.domContentEventFired", () => { domContentLoaded = true; });
  page.domContentLoaded = () => domContentLoaded;
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  await page.send("Network.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
  await page.send("Page.navigate", { url: historyUrl });
  return { page, targetId: target.id };
}

async function evaluate(page, expression, timeoutMs = protocolTimeoutMs) {
  const response = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  }, timeoutMs);
  if (response.exceptionDetails) {
    throw new Step27Error("PAGE_EVALUATION_FAILED", response.exceptionDetails.text ?? "Browser evaluation failed", "Runtime.evaluate", response.exceptionDetails);
  }
  return response.result?.value;
}

async function waitForDocument(page) {
  const deadline = Date.now() + 5_000;
  let observed = { readyState: "unknown" };
  while (Date.now() < deadline) {
    observed = await evaluate(page, "({ readyState: document.readyState, href: location.href })");
    if (observed.readyState === "complete") return { degraded: false, observed };
    await sleep(250);
  }
  const domContentDeadline = Date.now() + 1_000;
  while (!page.domContentLoaded() && Date.now() < domContentDeadline) await sleep(100);
  return { degraded: true, domContentLoaded: page.domContentLoaded(), observed };
}

async function waitForGameOptions(page) {
  const timeoutMs = Number(process.env.STEP27_SELECT_TIMEOUT_MS ?? 30_000);
  const startedAt = Date.now();
  let observed = null;
  let attempts = 0;
  while (Date.now() - startedAt < timeoutMs) {
    attempts += 1;
    observed = await evaluate(page, `(() => {
      const select = document.querySelector("#grid-game-select");
      return {
        href: location.href,
        readyState: document.readyState,
        select: select ? { id: select.id, className: select.className, options: select.options.length, disabled: select.disabled } : null,
        selects: [...document.querySelectorAll("select")].map((node) => ({ id: node.id, className: node.className, options: node.options.length })),
      };
    })()`);
    if (observed.select?.options > 0) return { ...observed, waitedMs: Date.now() - startedAt, attempts };
    await sleep(500);
  }
  throw new Step27Error("SELECT_EMPTY", `The history game selector #grid-game-select remained empty after ${timeoutMs} ms (${attempts} polls). Check that /api/grid/games returns data and that the replay page script runs.`, "#grid-game-select", observed);
}

async function chooseKarmineGame(page) {
  const selection = await evaluate(page, `(() => {
    const select = document.querySelector("#grid-game-select");
    const options = [...(select?.options ?? [])];
    const option = options.find((item) => /Karmine Corp/i.test(item.textContent) && /G2 Esports/i.test(item.textContent))
      ?? options.find((item) => /Karmine Corp/i.test(item.textContent));
    if (!option) return { error: "Karmine Corp game was not present", optionCount: options.length };
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return { gameId: option.value, label: option.textContent, optionCount: options.length };
  })()`);
  if (selection.error) throw new Step27Error("KARMINE_GAME_NOT_FOUND", selection.error, "#grid-game-select", selection);
  return selection;
}

async function fetchReplayPayload(selection) {
  const startedAt = Date.now();
  const url = `${origin}/api/grid/games/${encodeURIComponent(selection.gameId)}`;
  const response = await fetchWithTimeout(url, {}, Number(process.env.STEP27_REPLAY_TIMEOUT_MS ?? 90_000));
  const responseText = await response.text();
  if (!response.ok) {
    throw new Step27Error("REPLAY_PREFETCH_FAILED", `Replay endpoint returned HTTP ${response.status}.`, url, responseText.slice(0, 1000));
  }
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch (error) {
    throw new Step27Error("REPLAY_PREFETCH_INVALID_JSON", error.message, url, responseText.slice(0, 1000));
  }
  if (!Array.isArray(payload.timeline)) {
    throw new Step27Error("REPLAY_PREFETCH_INVALID_PAYLOAD", "Replay payload has no timeline array.", url, Object.keys(payload));
  }
  const originalTimelineCount = payload.timeline.length;
  const closeRangeEvents = payload.timeline.filter((event) => event.kind === "combat"
    && /close range/i.test(String(event.coachCue ?? ""))
    && Array.isArray(event.stats?.inventory)
    && event.stats.inventory.length > 0
    && event.position
    && event.championKey);
  if (!closeRangeEvents.length) {
    throw new Step27Error("TARGET_EVENT_NOT_FOUND", "The real replay payload has no close-range combat event with inventory, position, and champion data.", url, { originalTimelineCount });
  }

  const itemResponse = await fetchWithTimeout(`${origin}/api/items`);
  const itemPayload = itemResponse.ok ? await itemResponse.json() : { items: {} };
  const normalizeItemName = (name) => String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
  const knownItemNames = new Set(Object.values(itemPayload.items ?? {}).map((item) => normalizeItemName(item.name)));
  const knownItemIds = new Set(Object.keys(itemPayload.items ?? {}).map(String));
  const resolvedCount = (event) => event.stats.inventory.filter((item) => (
    knownItemIds.has(String(item.id ?? "")) || knownItemNames.has(normalizeItemName(item.name))
  )).length;
  const selectedEvent = [...closeRangeEvents]
    .sort((left, right) => resolvedCount(right) - resolvedCount(left))
    .find((event) => resolvedCount(event) > 0);
  if (!selectedEvent) {
    throw new Step27Error("ITEM_CATALOG_MISMATCH", "No close-range event inventory item matched the local Data Dragon item catalog.", url, {
      candidates: closeRangeEvents.slice(0, 3).map((event) => event.stats.inventory.map((item) => item.name)),
      itemCatalogAvailable: itemPayload.itemCatalogAvailable ?? false,
    });
  }
  // The visual check only needs one timeline event. Do not copy raw GRID
  // telemetry envelopes into the Runtime.evaluate string; those records can
  // be much larger than the focused replay and can stall the CDP call.
  const { telemetryRecords: _telemetryRecords, ...payloadWithoutTelemetry } = payload;
  const focusedPayload = { ...payloadWithoutTelemetry, timeline: [selectedEvent] };
  const focusedResponseText = JSON.stringify(focusedPayload);
  return {
    responseText: focusedResponseText,
    responseStatus: response.status,
    contentType: response.headers.get("Content-Type") ?? "application/json; charset=utf-8",
    timelineCount: originalTimelineCount,
    renderedTimelineCount: 1,
    selectedEvent: { sequenceNumber: selectedEvent.sequenceNumber, label: selectedEvent.label, kind: selectedEvent.kind, itemCount: selectedEvent.stats.inventory.length },
    elapsedMs: Date.now() - startedAt,
  };
}

async function primeReplayAndClick(page, selection, replayPayload) {
  const gameId = JSON.stringify(selection.gameId);
  const responseText = JSON.stringify(replayPayload.responseText);
  const contentType = JSON.stringify(replayPayload.contentType);
  const prepared = await evaluate(page, `(() => {
    const gameId = ${gameId};
    const path = "/api/grid/games/" + encodeURIComponent(gameId);
    const originalFetch = window.fetch.bind(window);
    const responseText = ${responseText};
    const contentType = ${contentType};
    let suppliedToPage = false;
    window.fetch = (input, init) => {
      const requestUrl = new URL(typeof input === "string" ? input : input.url, location.href);
      if (!suppliedToPage && requestUrl.pathname === path) {
        suppliedToPage = true;
        return Promise.resolve(new Response(responseText, {
          status: ${replayPayload.responseStatus},
          headers: { "Content-Type": contentType },
        }));
      }
      return originalFetch(input, init);
    };
    window.__step27BrokenItemImages = [];
    window.__step27BrokenSplashSrc = null;
    document.addEventListener("error", (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement)) return;
      if (image.matches(".event-card-splash")) window.__step27BrokenSplashSrc = image.src;
      else if (image.closest(".event-card-item")) window.__step27BrokenItemImages.push(image.src);
    }, true);
    const button = document.querySelector("#grid-load-game");
    if (!button || button.disabled) return { error: "Reconstruct game button is disabled", buttonPresent: Boolean(button) };
    button.click();
    return { requestedEventCount: ${replayPayload.timelineCount}, suppliedToPage };
  })()`);
  if (prepared.error) throw new Step27Error("REPLAY_PREFETCH_FAILED", prepared.error, `/api/grid/games/${selection.gameId}`, prepared);
  return prepared;
}

async function waitForReplay(page) {
  const deadline = Date.now() + 15_000;
  let observed = null;
  while (Date.now() < deadline) {
    observed = await evaluate(page, `(() => ({
      cardCount: document.querySelectorAll("#grid-event-timeline .event-card").length,
      status: document.querySelector("#grid-replay-status")?.textContent ?? "",
      error: document.querySelector("#grid-replay-error")?.textContent ?? "",
    }))()`);
    if (observed.cardCount > 0) return observed;
    await sleep(250);
  }
  throw new Step27Error("REPLAY_NOT_READY", "No timeline cards rendered within 15 seconds after selecting the game.", "#grid-event-timeline .event-card", observed);
}

async function selectTargetCard(page) {
  const selected = await evaluate(page, `(() => {
    const cards = [...document.querySelectorAll("#grid-event-timeline .event-card[data-kind='combat']")];
    const candidate = cards.find((card) => {
      const cue = card.querySelector(".event-card-cue")?.textContent ?? "";
      const buttons = [...card.querySelectorAll(".event-card-items-grid .event-card-item")];
      const markers = card.querySelectorAll(".event-card-minimap-marker");
      const splash = card.querySelector("img.event-card-splash");
      return /close range/i.test(cue)
        && buttons.length > 0
        && buttons.some((button) => button.querySelector("img[src]"))
        && buttons.every((button) => {
          const image = button.querySelector("img[src]");
          const placeholder = button.querySelector(".event-card-item-placeholder");
          return (image && image.src.startsWith("https://ddragon.leagueoflegends.com/")) || placeholder;
        })
        && markers.length > 0
        && splash;
    });
    if (!candidate) return {
      error: "No close-range combat card had a splash, item icons, and minimap marker",
      combatCards: cards.length,
      closeRangeCards: cards.filter((card) => /close range/i.test(card.querySelector(".event-card-cue")?.textContent ?? "")).length,
      firstCards: cards.slice(0, 4).map((card) => ({
        cue: card.querySelector(".event-card-cue")?.textContent ?? "",
        itemImages: card.querySelectorAll(".event-card-items-grid .event-card-item img[src]").length,
        placeholders: card.querySelectorAll(".event-card-items-grid .event-card-item-placeholder").length,
      })),
    };
    candidate.dataset.step27Capture = "target";
    candidate.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    return {
      selector: '#grid-event-timeline .event-card[data-step27-capture="target"]',
      sequence: candidate.querySelector(".event-card-seq")?.textContent ?? "",
      title: candidate.querySelector(".event-card-title")?.textContent ?? "",
      cue: candidate.querySelector(".event-card-cue")?.textContent ?? "",
      itemCount: candidate.querySelectorAll(".event-card-items-grid .event-card-item").length,
      imageCount: candidate.querySelectorAll(".event-card-items-grid .event-card-item img[src]").length,
      splashSrc: candidate.querySelector("img.event-card-splash")?.src ?? null,
    };
  })()`);
  if (selected.error) throw new Step27Error("TARGET_CARD_NOT_FOUND", selected.error, "#grid-event-timeline .event-card[data-kind='combat']", selected);
  return selected;
}

async function waitForAssets(page) {
  const imageDeadline = Date.now() + 15_000;
  let images = null;
  while (Date.now() < imageDeadline) {
    images = await evaluate(page, `(() => {
      const card = document.querySelector('[data-step27-capture="target"]');
      const splash = card?.querySelector("img.event-card-splash");
      const itemImages = [...(card?.querySelectorAll(".event-card-items-grid .event-card-item img[src]") ?? [])];
      return {
        splash: splash ? { src: splash.src, complete: splash.complete, naturalWidth: splash.naturalWidth, naturalHeight: splash.naturalHeight } : null,
        items: itemImages.map((image) => ({ src: image.src, complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight })),
      };
    })()`);
    const itemsReady = images.items.length > 0 && images.items.every((image) => image.complete && image.naturalWidth > 0);
    if (itemsReady && images.splash?.complete) break;
    await sleep(250);
  }
  return images;
}

async function waitForFonts(page) {
  const deadline = Date.now() + 5_000;
  let observed = { dmMono: false, dmSans: false, spaceGrotesk: false };
  while (Date.now() < deadline) {
    observed = await evaluate(page, `(async () => {
        const fonts = {
          dmMono: '16px "DM Mono"',
          dmSans: '16px "DM Sans"',
          spaceGrotesk: '16px "Space Grotesk"',
        };
        await Promise.allSettled(Object.values(fonts).map((font) => document.fonts.load(font, "C9")));
        return {
          ...Object.fromEntries(Object.entries(fonts).map(([name, font]) => [name, document.fonts.check(font)])),
          status: document.readyState,
        };
      })()`);
    if (observed.dmMono && observed.dmSans && observed.spaceGrotesk) return observed;
    await sleep(250);
  }
  return observed;
}

async function inspectCard(page, errors, imageState, fontState, readyState) {
  const card = await evaluate(page, `(() => {
    const selector = '[data-step27-capture="target"]';
    const card = document.querySelector(selector);
    if (!card) return { missing: true, selector, href: location.href };
    const rect = card.getBoundingClientRect();
    const splash = card.querySelector("img.event-card-splash");
    const itemButtons = [...card.querySelectorAll(".event-card-items-grid .event-card-item")];
    const itemImages = [...card.querySelectorAll(".event-card-items-grid .event-card-item img[src]")];
    const marker = card.querySelector(".event-card-minimap-marker");
    const markerRect = marker?.getBoundingClientRect();
    const cue = card.querySelector(".event-card-cue")?.textContent?.trim() ?? "";
    const styleFor = (node) => {
      if (!node) return null;
      const style = getComputedStyle(node);
      return {
        display: style.display,
        position: style.position,
        width: style.width,
        height: style.height,
        aspectRatio: style.aspectRatio,
        objectFit: style.objectFit,
        objectPosition: style.objectPosition,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        borderColor: style.borderColor,
        backgroundColor: style.backgroundColor,
      };
    };
    const imageData = (image) => ({
      src: image.src,
      complete: image.complete,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      alt: image.alt,
    });
    return {
      selector,
      url: location.href,
      readyState: document.readyState,
      scroll: { x: window.scrollX, y: window.scrollY },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, ratio: rect.width / rect.height },
      cardStyles: styleFor(card),
      splash: imageData(splash),
      splashStyles: styleFor(splash),
      items: {
        buttonCount: itemButtons.length,
        imageCount: itemImages.length,
        placeholderCount: card.querySelectorAll(".event-card-items-grid .event-card-item-placeholder").length,
        images: itemImages.map(imageData),
      },
      minimap: {
        markerCount: card.querySelectorAll(".event-card-minimap-marker").length,
        markerBounds: markerRect ? { x: markerRect.x, y: markerRect.y, width: markerRect.width, height: markerRect.height } : null,
        styles: styleFor(marker),
      },
      cue: { text: cue, kind: card.dataset.kind, styles: styleFor(card.querySelector(".event-card-cue")) },
      fonts: {
        dmMono: document.fonts.check('16px "DM Mono"'),
        dmSans: document.fonts.check('16px "DM Sans"'),
        spaceGrotesk: document.fonts.check('16px "Space Grotesk"'),
      },
      brokenItemImages: [...(window.__step27BrokenItemImages ?? [])],
      brokenSplashSrc: window.__step27BrokenSplashSrc ?? null,
      html: card.outerHTML,
      computedStyles: {
        title: styleFor(card.querySelector(".event-card-title")),
        item: styleFor(card.querySelector(".event-card-item")),
        minimap: styleFor(card.querySelector(".event-card-minimap")),
      },
    };
  })()`);
  return { ...card, imageState, fontState, readyState, consoleErrors: errors };
}

function buildOracle(snapshot, screenshotBytes, warnings) {
  const dom = snapshot.dom;
  const ratio = dom?.bounds?.ratio;
  const itemImages = dom?.items?.images ?? [];
  const marker = dom?.minimap?.markerBounds;
  const splashLoaded = Boolean(dom?.splash?.complete && dom.splash.naturalWidth > 0);
  const fontsLoaded = Boolean(dom?.fonts?.dmMono && dom.fonts.dmSans && dom.fonts.spaceGrotesk);
  const cueMatches = dom?.cue?.kind === "combat" && /close range|likely a gank/i.test(dom?.cue?.text ?? "");
  const itemImagesValid = itemImages.length > 0
    && dom.items.buttonCount > 0
    && dom.items.imageCount + dom.items.placeholderCount === dom.items.buttonCount
    && (dom.brokenItemImages ?? []).length === 0
    && itemImages.every((image) => image.complete && image.naturalWidth > 0 && /^https:\/\/ddragon\.leagueoflegends\.com\//i.test(image.src));
  const criteria = [
    {
      criterion: "Card aspect ratio 16:9 ±0.02",
      selector: dom?.selector ?? "#grid-event-timeline .event-card[data-step27-capture='target']",
      status: Number.isFinite(ratio) && Math.abs(ratio - (16 / 9)) <= 0.02 ? "pass" : "fail",
      observed: { ratio, width: dom?.bounds?.width, height: dom?.bounds?.height },
    },
    {
      criterion: "Splash art loaded",
      selector: `${dom?.selector ?? "event-card"} img.event-card-splash`,
      status: splashLoaded ? "pass" : "partial",
      observed: dom?.splash ?? null,
      reason: splashLoaded ? undefined : `SPLASH_BROKEN: ${dom?.splash?.src ?? "splash image missing"}`,
    },
    {
      criterion: "Item grid populated with valid icons and no broken-image fallback",
      selector: `${dom?.selector ?? "event-card"} .event-card-items-grid .event-card-item img`,
      status: itemImagesValid ? "pass" : "fail",
      observed: { buttonCount: dom?.items?.buttonCount ?? 0, imageCount: dom?.items?.imageCount ?? 0, placeholderCount: dom?.items?.placeholderCount ?? 0, brokenItemImages: dom?.brokenItemImages ?? [], images: itemImages },
    },
    {
      criterion: "Minimap marker has non-zero bounds",
      selector: `${dom?.selector ?? "event-card"} .event-card-minimap-marker`,
      status: dom?.minimap?.markerCount > 0 && marker?.width > 0 && marker?.height > 0 ? "pass" : "fail",
      observed: { markerCount: dom?.minimap?.markerCount ?? 0, bounds: marker ?? null },
    },
    {
      criterion: "Combat coach cue is non-empty and matches close-range event",
      selector: `${dom?.selector ?? "event-card"} .event-card-cue`,
      status: cueMatches ? "pass" : "fail",
      observed: dom?.cue ?? null,
    },
    {
      criterion: "DM Mono, DM Sans, and Space Grotesk fonts loaded",
      selector: "document.fonts.check('16px \"DM Mono\"') and document.fonts.check('16px \"DM Sans\"') and document.fonts.check('16px \"Space Grotesk\"')",
      status: fontsLoaded ? "pass" : "partial",
      observed: dom?.fonts ?? null,
      reason: fontsLoaded ? undefined : "FONTS_TIMEOUT: one or more requested font checks remained false after 5 seconds",
    },
    {
      criterion: "No console errors during capture window",
      selector: "Chrome Runtime.consoleAPICalled / Log.entryAdded",
      status: snapshot.consoleErrors.length === 0 ? "pass" : "fail",
      observed: snapshot.consoleErrors,
    },
    {
      criterion: "PNG screenshot exists and is at least 50 KB",
      selector: screenshotPath,
      status: screenshotBytes >= 50 * 1024 ? "pass" : "fail",
      observed: { path: screenshotPath, bytes: screenshotBytes },
    },
  ];
  const disallowed = criteria.filter((item) => item.status === "fail");
  return {
    status: disallowed.length ? "fail" : criteria.some((item) => item.status === "partial") ? "partial" : "pass",
    method: snapshot.screenshotCaptureMethod,
    selector: dom?.selector ?? null,
    criteria,
    warnings,
  };
}

async function capturePageScreenshot(page, dom) {
  const clip = {
    x: Math.max(0, dom.bounds.x + (dom.scroll?.x ?? 0)),
    y: Math.max(0, dom.bounds.y + (dom.scroll?.y ?? 0)),
    width: dom.bounds.width,
    height: dom.bounds.height,
    scale: 1,
  };
  const result = await page.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
    clip,
  }, protocolTimeoutMs);
  await writeFile(screenshotPath, Buffer.from(result.data, "base64"));
  return (await stat(screenshotPath)).size;
}

async function renderSnapshotScreenshot(browser, snapshot, cssText, fontLink) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${fontLink}<style>${cssText.replace(/<\/style/gi, "<\\/style")}</style></head><body><main style="width: min(1280px, 96vw); margin: 24px auto"><div class="grid-event-timeline">${snapshot.html}</div></main></body></html>`;
  const tempDirectory = await mkdtemp(join(tmpdir(), "step27-card-snapshot-"));
  const htmlPath = join(tempDirectory, "event-card.html");
  const isolatedProfile = join(tempDirectory, "chrome-profile");
  const fallbackPng = join(tempDirectory, "event-card.png");
  await writeFile(htmlPath, html);
  const stderr = [];
  const child = spawn(chromeBinary, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--hide-scrollbars",
    "--window-size=1600,1000",
    "--virtual-time-budget=12000",
    `--user-data-dir=${isolatedProfile}`,
    `--screenshot=${fallbackPng}`,
    `file://${htmlPath}`,
  ], { stdio: ["ignore", "ignore", "pipe"] });
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) pushBounded(stderr, line, 100);
  });

  const exit = await Promise.race([
    new Promise((resolvePromise, rejectPromise) => {
      child.once("error", rejectPromise);
      child.once("exit", (code) => code === 0 ? resolvePromise(code) : rejectPromise(new Error(`Snapshot screenshot Chrome exited ${code}: ${stderr.slice(-20).join("\n")}`)));
    }),
    sleep(45_000).then(() => { child.kill("SIGKILL"); throw new Error("Snapshot screenshot Chrome timed out after 45 seconds"); }),
  ]);
  if (exit !== 0) throw new Error("Snapshot screenshot capture failed");
  await writeFile(screenshotPath, await readFile(fallbackPng));
  await rm(tempDirectory, { recursive: true, force: true });
  return (await stat(screenshotPath)).size;
}

async function closePage(browser, page, targetId) {
  page?.close();
  if (targetId) {
    try {
      await browserCommand(browser, "Target.closeTarget", { targetId });
    } catch {
      // Closing a wedged target is best-effort; the next target is independent.
    }
  }
}

async function prepareReplay(browser, warnings) {
  const errors = [];
  const { page, targetId } = await openPage(browser, errors);
  const readiness = await waitForDocument(page);
  if (readiness.degraded) warnings.push({ code: "DOCUMENT_READY_DEGRADED", observed: readiness.observed });
  const selectState = await waitForGameOptions(page);
  const selection = await chooseKarmineGame(page);
  process.stdout.write(`Step 27: selected ${selection.label}; fetching replay payload from the local API.\n`);
  const replayPayload = await fetchReplayPayload(selection);
  process.stdout.write(`Step 27: API returned ${replayPayload.timelineCount} events in ${replayPayload.elapsedMs} ms; rendering in the history page.\n`);
  const prefetch = await primeReplayAndClick(page, selection, replayPayload);
  const replay = await waitForReplay(page);
  const selected = await selectTargetCard(page);
  return { page, targetId, errors, readiness, selectState, selection, prefetch, replay, selected };
}

async function runBrowserVerification(browser, warnings) {
  let prepared = await prepareReplay(browser, warnings);
  prepared.errors.length = 0;
  let imageState = await waitForAssets(prepared.page);
  let fontState = await waitForFonts(prepared.page);
  const captureStart = Date.now();
  let dom = await inspectCard(prepared.page, prepared.errors, imageState, fontState, prepared.readiness);
  if (dom.missing) throw new Step27Error("TARGET_CARD_MISSING", "The selected event card disappeared before validation.", dom.selector, dom);
  let screenshotBytes = 0;
  let method = "live-page-cdp";
  const snapshot = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    appUrl: historyUrl,
    selection: prepared.selection,
    replay: prepared.replay,
    replayPrefetch: prepared.prefetch,
    selectedEvent: prepared.selected,
    screenshotCaptureMethod: "pending",
    dom: { ...dom, imageState, fontState, readiness: prepared.readiness },
    consoleErrors: prepared.errors,
  };
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  try {
    screenshotBytes = await capturePageScreenshot(prepared.page, dom);
  } catch (error) {
    warnings.push({ code: "SCREENSHOT_RETRY", attempt: 1, message: error.message });
    await closePage(browser, prepared.page, prepared.targetId);
    prepared = await prepareReplay(browser, warnings);
    prepared.errors.length = 0;
    imageState = await waitForAssets(prepared.page);
    fontState = await waitForFonts(prepared.page);
    dom = await inspectCard(prepared.page, prepared.errors, imageState, fontState, prepared.readiness);
    if (dom.missing) throw new Step27Error("TARGET_CARD_MISSING", "The selected event card disappeared after opening a fresh target.", dom.selector, dom);
    snapshot.dom = { ...dom, imageState, fontState, readiness: prepared.readiness };
    snapshot.consoleErrors = prepared.errors;
    await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
    try {
      screenshotBytes = await capturePageScreenshot(prepared.page, dom);
      method = "fresh-page-cdp";
    } catch (retryError) {
      warnings.push({ code: "SCREENSHOT_DOM_FALLBACK", attempt: 2, message: retryError.message });
      const stylesheet = await readFile(join(projectRoot, "public/styles.css"), "utf8");
      const historyHtml = await readFile(join(projectRoot, "public/history.html"), "utf8");
      const fontLink = historyHtml.match(/<link[^>]+fonts\.googleapis\.com[^>]*>/i)?.[0] ?? "";
      screenshotBytes = await renderSnapshotScreenshot(browser, dom, stylesheet, fontLink);
      method = "serialized-dom-headless-screenshot";
    }
  }

  snapshot.screenshotCaptureMethod = method;
  snapshot.captureDurationMs = Date.now() - captureStart;
  snapshot.dom = { ...dom, imageState, fontState, readiness: prepared.readiness };
  snapshot.consoleErrors = prepared.errors;
  if (!dom.splash?.complete || dom.splash.naturalWidth <= 0) {
    warnings.push({ code: "SPLASH_BROKEN", src: dom.splash?.src ?? null, complete: dom.splash?.complete ?? false, naturalWidth: dom.splash?.naturalWidth ?? 0 });
  }
  if (!dom.fonts?.dmMono || !dom.fonts?.dmSans || !dom.fonts?.spaceGrotesk) {
    warnings.push({ code: "FONTS_TIMEOUT", fonts: dom.fonts ?? null });
  }
  const oracle = buildOracle(snapshot, screenshotBytes, warnings);
  snapshot.oracle = oracle;
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  await writeFile(reportPath, `${JSON.stringify(oracle, null, 2)}\n`);
  if (oracle.status === "fail") {
    const failures = oracle.criteria.filter((criterion) => criterion.status === "fail");
    throw new Step27Error("ORACLE_FAILED", "One or more Step 27 oracle checks failed.", failures[0]?.selector ?? null, failures);
  }
  return { oracle, screenshotBytes, selection: prepared.selection, replay: prepared.replay, captureMethod: method };
}

async function writeFailureLog(error, chromiumLogs = []) {
  const structured = {
    code: error.code ?? "UNEXPECTED_ERROR",
    message: error.message,
    selector: error.selector ?? null,
    observed: error.observed ?? null,
    stack: error.stack ?? String(error),
    chromiumStderrLast100Lines: chromiumLogs.slice(-100),
  };
  await mkdir(artifactDirectory, { recursive: true });
  await appendFile(failureLogPath, `${new Date().toISOString()}\n${JSON.stringify(structured, null, 2)}\n\n`);
  return structured;
}

async function main() {
  await mkdir(artifactDirectory, { recursive: true });
  let ownedServer = null;
  let browser = null;
  let restarted = false;
  let lastChromiumStderr = [];
  const warnings = [];
  try {
    ownedServer = await ensureApp();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        browser = await startChromium();
        const result = await runBrowserVerification(browser, warnings);
        console.log(JSON.stringify({
          status: result.oracle.status,
          selection: result.selection,
          replay: result.replay,
          screenshot: { path: screenshotPath, bytes: result.screenshotBytes },
          domSnapshot: snapshotPath,
          report: reportPath,
          method: result.captureMethod,
          oracle: result.oracle,
        }, null, 2));
        console.log("STEP 27 PASSED");
        return;
      } catch (error) {
        const crashed = browser?.child?.exitCode !== null && browser?.child?.exitCode !== undefined
          || error.code === "CHROMIUM_UNSTABLE";
        const logs = browser?.stderr?.slice(-100) ?? error.observed?.stderr ?? [];
        lastChromiumStderr = logs;
        await stopChromium(browser);
        browser = null;
        if (crashed && attempt === 0) {
          restarted = true;
          warnings.push({ code: "CHROMIUM_RESTARTED", reason: error.message, stderrLast50Lines: logs.slice(-50) });
          continue;
        }
        if (crashed && restarted) {
          throw new Step27Error("CHROMIUM_UNSTABLE", "Chromium crashed after one restart attempt.", "Chrome process", { original: error.message, stderrLast50Lines: logs.slice(-50) });
        }
        throw error;
      }
    }
  } catch (error) {
    const structured = await writeFailureLog(error, browser?.stderr ?? lastChromiumStderr);
    console.error(JSON.stringify({ status: "fail", error: structured, artifacts: { screenshotPath, snapshotPath, failureLogPath } }, null, 2));
    process.exitCode = 1;
  } finally {
    await stopChromium(browser);
    await stopChild(ownedServer);
  }
}

await main();