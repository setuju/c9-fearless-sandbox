import { renderEventCard } from "./history-timeline.mjs";
import { buildUploadedReplay, buildGridReplayGames, decodeGridFile, parseGridJsonl } from "./history-upload.mjs";

const elements = {
  replayStatus: document.querySelector("#grid-replay-status"),
  replayValidCount: document.querySelector("#grid-replay-valid-count"),
  replayNote: document.querySelector("#grid-replay-note"),
  replayError: document.querySelector("#grid-replay-error"),
  gameSelect: document.querySelector("#grid-game-select"),
  includeInvalid: document.querySelector("#grid-include-invalid"),
  loadGame: document.querySelector("#grid-load-game"),
  fileUpload: document.querySelector("#grid-file-upload"),
  uploadGameLabel: document.querySelector("#grid-upload-game-label"),
  uploadGameSelect: document.querySelector("#grid-upload-game-select"),
  uploadStatus: document.querySelector("#grid-upload-status"),
  uploadError: document.querySelector("#grid-upload-error"),
  sampleButton: document.querySelector("#load-sample-btn"),
  gameValidity: document.querySelector("#grid-game-validity"),
  result: document.querySelector("#grid-replay-result"),
  resultTitle: document.querySelector("#grid-result-title"),
  resultMeta: document.querySelector("#grid-result-meta"),
  resultOutcome: document.querySelector("#grid-result-outcome"),
  resultLimits: document.querySelector("#grid-result-limits"),
  teamReviews: document.querySelector("#grid-team-reviews"),
  streamStats: document.querySelector("#grid-stream-stats"),
  timeline: document.querySelector("#grid-event-timeline"),
  timelineEmpty: document.querySelector("#grid-timeline-empty"),
  mistakeAnalysis: document.querySelector("#mistake-analysis"),
  mistakeContent: document.querySelector("#mistake-content"),
  whatIfContent: document.querySelector("#what-if-content"),
  escortContent: document.querySelector("#escort-content"),
  winCauseContent: document.querySelector("#win-cause-content"),
  detailDialog: document.querySelector("#replay-detail-dialog"),
  detailTitle: document.querySelector("#replay-detail-title"),
  detailContent: document.querySelector("#replay-detail-content"),
};

let gridGames = [];
let uploadedGridGames = [];
let uploadedGridStream = null;
let championCatalog = new Map();
let itemCatalog = new Map();
let detailsCatalogPromise = null;
let detailReturnFocus = null;

async function request(path) {
  const response = await fetch(path);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "The request could not be completed.");
  return payload;
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function hideError(element) {
  element.textContent = "";
  element.hidden = true;
}

function normalizeName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function getChampion(name) {
  return championCatalog.get(normalizeName(name)) ?? null;
}

function championPlaceholder(name, className) {
  const placeholder = document.createElement("span");
  placeholder.className = `${className} champion-icon-placeholder`;
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.textContent = String(name || "?").trim().charAt(0).toLocaleUpperCase("en-US") || "?";
  return placeholder;
}

function renderChampionIcon(name, className) {
  const champion = getChampion(name);
  if (!champion?.squareIconUrl) return championPlaceholder(name, className);
  const image = document.createElement("img");
  image.className = className;
  image.src = champion.squareIconUrl;
  image.alt = "";
  image.title = champion.displayName;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.replaceWith(championPlaceholder(name, className)), { once: true });
  return image;
}

function openDetails(title, lines, trigger) {
  elements.detailTitle.textContent = title;
  elements.detailContent.replaceChildren(...lines.filter(Boolean).map((line) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    return paragraph;
  }));
  detailReturnFocus = trigger;
  elements.detailDialog.showModal();
}

function loadDetailsCatalogs() {
  if (detailsCatalogPromise) return detailsCatalogPromise;
  detailsCatalogPromise = Promise.all([
    request("/api/champions").then((payload) => {
      championCatalog.clear();
      for (const champion of Object.values(payload.champions ?? {})) {
        championCatalog.set(normalizeName(champion.displayName), champion);
        championCatalog.set(normalizeName(champion.ddragonKey), champion);
      }
    }),
    request("/api/items").then((payload) => {
      itemCatalog = new Map(Object.entries(payload.items ?? {}));
    }),
  ]).catch(() => {
    championCatalog.clear();
    itemCatalog.clear();
  });
  return detailsCatalogPromise;
}

function renderGameSelection() {
  const game = gridGames.find((candidate) => candidate.gameId === elements.gameSelect.value);
  elements.loadGame.disabled = !game;
  if (!game) {
    elements.gameValidity.textContent = "";
    return;
  }
  elements.gameValidity.textContent = game.eligible
    ? "Finished and session_valid=true; outcome metadata is eligible for verified win/loss review."
    : `Unverified: ${game.validityReasons.join("; ")}. Timeline may be inspected, but no verified win/loss analysis will be shown.`;
}

async function loadGridGames() {
  const includeInvalid = elements.includeInvalid.checked;
  const payload = await request(`/api/grid/games?limit=2000${includeInvalid ? "&includeInvalid=true" : ""}`);
  gridGames = payload.games ?? [];
  elements.gameSelect.replaceChildren(...gridGames.map((game) => {
    const option = document.createElement("option");
    option.value = game.gameId;
    const teams = game.teams.map((team) => team.name).join(" vs ");
    const result = game.eligible
      ? `winner ${game.teams.find((team) => team.id === game.winnerTeamId)?.name ?? "unknown"}`
      : "unverified session";
    option.textContent = `${game.startedAt?.slice(0, 10) ?? "date n/a"} · ${teams} · game ${game.gameNumber} · ${result}`;
    return option;
  }));
  elements.gameSelect.disabled = gridGames.length === 0;
  elements.replayValidCount.textContent = `${payload.summary.eligibleGameCount} eligible · ${payload.summary.excludedGameCount} excluded`;
  elements.replayStatus.textContent = includeInvalid
    ? `Showing ${gridGames.length} games, including invalid or unfinished sessions; only eligible games receive verified outcome analysis.`
    : `Showing ${gridGames.length} finished, valid games. ${payload.summary.excludedGameCount} invalid or unfinished rows are filtered.`;
  renderGameSelection();
}

async function loadGridReplayStatus() {
  try {
    const status = await request("/api/grid/status");
    elements.replayNote.textContent = status.note;
    if (!status.available) {
      elements.replayStatus.textContent = "Local GRID data is not configured.";
      elements.replayValidCount.textContent = "Local dataset unavailable";
      elements.gameSelect.disabled = true;
      elements.loadGame.disabled = true;
      return;
    }
    elements.replayStatus.textContent = `Local metadata available: ${status.gameCount} LoL game rows; ${status.eligibleGameCount} eligible for verified outcome review.`;
    await loadGridGames();
  } catch (error) {
    elements.replayStatus.textContent = "Historical GRID replay unavailable.";
    showError(elements.replayError, error.message);
  }
}

function appendReviewList(container, title, lines) {
  const section = document.createElement("section");
  const heading = document.createElement("h4");
  heading.textContent = title;
  const list = document.createElement("ul");
  for (const line of lines ?? []) {
    const item = document.createElement("li");
    item.textContent = typeof line === "string" ? line : `${line.evidence} Remediation: ${line.remediation}`;
    list.append(item);
  }
  section.append(heading, list);
  container.append(section);
}

function renderMistakeAnalysis(data) {
  elements.mistakeAnalysis.hidden = !data;
  elements.mistakeContent.replaceChildren();
  if (!data) {
    renderWhatIf([]);
    renderEscort(null);
    return;
  }
  if (!data.mistakes?.length) {
    const empty = document.createElement("p");
    empty.className = "grid-data-boundary";
    empty.textContent = data.outcomeVerified
      ? "No event-based mistakes matched the current rules in this game."
      : "No mistakes were derived; this session is not eligible for verified outcome attribution.";
    elements.mistakeContent.append(empty);
  } else {
    const list = document.createElement("ul");
    list.className = "history-analysis-list";
    for (const mistake of data.mistakes) {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      const minute = Number.isFinite(Number(mistake.timeSec)) ? ` · ${Math.floor(Number(mistake.timeSec) / 60)}:${String(Math.floor(Number(mistake.timeSec) % 60)).padStart(2, "0")}` : "";
      heading.textContent = `${String(mistake.type).replaceAll("_", " ")}${minute} · ${mistake.role ?? "role unavailable"} · ${mistake.confidence} confidence`;
      const evidence = document.createElement("p");
      evidence.textContent = `Observed evidence: ${JSON.stringify(mistake.evidence ?? {})}`;
      const remediation = document.createElement("p");
      remediation.textContent = `Remediation: ${mistake.remediation}`;
      item.append(heading, evidence, remediation);
      list.append(item);
    }
    elements.mistakeContent.append(list);
  }
  renderWhatIf(data.whatIf ?? []);
  renderEscort(data.gameplayEscort ?? null);
}

function renderWhatIf(results) {
  elements.whatIfContent.replaceChildren();
  const section = document.createElement("section");
  section.className = "history-what-if-section";
  const heading = document.createElement("h3");
  heading.textContent = "What-if · historical slot alternatives";
  section.append(heading);
  if (!results?.length) {
    const note = document.createElement("p");
    note.textContent = "No slot-aligned alternatives have enough eligible same-team profile evidence.";
    section.append(note);
  } else {
    const list = document.createElement("ul");
    for (const result of results) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = `Slot ${result.slot} · ${result.role} · ${result.actual.champion} · ${result.actual.won ? "win" : "loss"}`;
      const narrative = document.createElement("p");
      narrative.textContent = result.narrative;
      const alternatives = document.createElement("ul");
      for (const alternative of result.alternatives ?? []) {
        const option = document.createElement("li");
        option.textContent = `${alternative.champion}: ${alternative.frequency} similar-slot pick${alternative.frequency === 1 ? "" : "s"} · ${(alternative.winRateWhenChosen * 100).toFixed(0)}% empirical wins · n=${alternative.sampleSize} · ${alternative.source ?? "empirical"}`;
        alternatives.append(option);
      }
      item.append(title, narrative, alternatives);
      list.append(item);
    }
    section.append(list);
  }
  elements.whatIfContent.append(section);
}

function renderEscort(data) {
  elements.escortContent.replaceChildren();
  if (!data) return;
  const section = document.createElement("section");
  section.className = "history-escort-section";
  const heading = document.createElement("h3");
  heading.textContent = `Support route observation · ${data.source === "empirical" ? "Empirical telemetry" : "Heuristic / unavailable"}`;
  const recommendation = document.createElement("p");
  recommendation.textContent = data.recommendation
    ? `First qualifying route: ${data.recommendation === "MidFirst" ? "Mid first" : "Top side first"} · sample ${data.sampleSize ?? 0}`
    : `Route destination unavailable · ${data.fallbackReason ?? "insufficient position evidence"}`;
  const rationale = document.createElement("p");
  rationale.textContent = data.rationale ?? "No route rationale available.";
  const itemContext = document.createElement("p");
  itemContext.textContent = data.itemContext ?? "Item-path comparison is unavailable from this replay.";
  section.append(heading, recommendation, rationale, itemContext);
  elements.escortContent.append(section);
}

function renderWinCauses(data) {
  elements.winCauseContent.replaceChildren();
  if (!data) return;
  const section = document.createElement("section");
  section.className = "history-win-causes";
  const heading = document.createElement("h3");
  heading.textContent = "Observed win causes · Empirical event evidence";
  section.append(heading);
  if (!data.outcomeVerified) {
    const note = document.createElement("p");
    note.textContent = "Unverified session: no win-cause attribution is made.";
    section.append(note);
  } else if (!data.winCauses?.length) {
    const note = document.createElement("p");
    note.textContent = "No win-cause rule met its evidence threshold.";
    section.append(note);
  } else {
    const list = document.createElement("ul");
    for (const cause of data.winCauses) {
      const item = document.createElement("li");
      const displayed = cause.displayedGankKillCount === undefined
        ? ""
        : ` · ${cause.displayedGankKillCount} displayed gank kills (raw evidence: ${cause.evidence?.rawGankKillCount ?? 0})`;
      item.textContent = `${String(cause.type).replaceAll("_", " ")}${displayed} · ${JSON.stringify(cause.evidence ?? {})}`;
      list.append(item);
    }
    section.append(list);
  }
  elements.winCauseContent.append(section);
}

window.C9HistoryAnalysis = Object.freeze({ renderMistakeAnalysis, renderWinCauses, renderWhatIf, renderEscort });

async function renderGridReplay(payload) {
  await loadDetailsCatalogs();
  const { game, analysis = {}, timeline = [], stream = {} } = payload;
  const mistakeAnalysis = analysis.mistakeAnalysis ?? null;
  elements.result.hidden = false;
  elements.resultTitle.textContent = `${(game.teams ?? []).map((team) => team.name).join(" vs ")} · game ${game.gameNumber}`;
  elements.resultMeta.textContent = `Series ${game.seriesId ?? "unavailable"} · patch ${game.patch ?? "unknown"} · ${game.startedAt ?? "start time unavailable"} · GRID game ${game.gameId ?? "synthetic sample"}`;
  elements.resultOutcome.textContent = game.outcomeVerified
    ? `${game.winner?.name ?? "Winner"} won · verified metadata`
    : "Outcome unverified";
  elements.resultLimits.textContent = `${payload.roleMetadataLimit ?? ""} ${(analysis.limitations ?? []).join(" ")}`;
  elements.teamReviews.replaceChildren();
  if (!analysis.byTeam?.length) {
    const note = document.createElement("p");
    note.className = "grid-data-boundary";
    note.textContent = `No verified win/loss attribution: ${(game.validityReasons ?? ["No verified outcome metadata."]).join("; ")}. This session is explicitly excluded from verified outcomes.`;
    elements.teamReviews.append(note);
  }
  for (const team of analysis.byTeam ?? []) {
    const card = document.createElement("article");
    card.className = "grid-team-review-card";
    const heading = document.createElement("h4");
    heading.textContent = `${team.teamName} · ${team.outcome.toLocaleUpperCase("en-US")}`;
    card.append(heading);
    appendReviewList(card, "Observed context (not causal proof)", team.observedAdvantages);
    appendReviewList(card, "Improvement opportunities", team.improvementOpportunities);
    appendReviewList(card, "Evidence-based review points & remediation", team.mistakes);
    elements.teamReviews.append(card);
  }
  elements.streamStats.textContent = `${stream.envelopesRead ?? 0} envelopes · ${stream.relevantEvents ?? 0} events · ${analysis.situationalGuidance?.length ?? 0} coaching cues · max line ${Math.round((stream.maxLineCharacters ?? 0) / 1024)} KiB`;
  elements.timeline.replaceChildren(...timeline.map((event) => renderEventCard(event, {
    document,
    itemCatalog,
    normalizeItemName: normalizeName,
    renderChampionIcon,
    openChampionDetails: (name, trigger) => {
      const champion = getChampion(name);
      openDetails(champion?.displayName ?? name, [
        champion?.title,
        `Tags · ${(champion?.tags ?? []).join(", ") || "not available"}`,
        `Roles · ${(champion?.roles ?? []).join(", ") || "not available"}`,
      ], trigger);
    },
    openItemDetails: (id, _details, _context, trigger) => {
      const item = itemCatalog.get(String(id));
      openDetails(item?.name ?? "Item details", [
        item?.description,
        item?.plaintext,
        `Cost · ${item?.gold?.total ?? "not available"}`,
      ], trigger);
    },
  })));
  elements.timelineEmpty.hidden = timeline.length > 0;
  renderMistakeAnalysis(mistakeAnalysis);
  renderWinCauses(mistakeAnalysis);
}

async function loadGridReplay() {
  const gameId = elements.gameSelect.value;
  if (!gameId) return;
  hideError(elements.replayError);
  elements.loadGame.disabled = true;
  elements.replayStatus.textContent = "Streaming and reconstructing the selected series feed…";
  try {
    const payload = await request(`/api/grid/games/${encodeURIComponent(gameId)}`);
    await renderGridReplay(payload);
    elements.replayStatus.textContent = payload.game.outcomeVerified
      ? "Timeline reconstructed. Win/loss observations are verified from finished, session_valid GRID metadata."
      : "Timeline reconstructed for inspection; the GRID session is not eligible for verified win/loss analysis.";
  } catch (error) {
    showError(elements.replayError, error.message);
    elements.replayStatus.textContent = "Could not reconstruct this game.";
  } finally {
    renderGameSelection();
  }
}

async function renderUploadedGridGame() {
  const index = Number(elements.uploadGameSelect.value) || 0;
  const game = uploadedGridGames[index];
  if (!game) return;
  const payload = buildUploadedReplay(game, uploadedGridGames.length, uploadedGridStream);
  await renderGridReplay(payload);
  elements.uploadStatus.textContent = `${payload.sourceNote} ${game.timeline.length} events shown; outcome and empirical rates are unverified.`;
}

async function uploadGridFile() {
  const [file] = elements.fileUpload.files ?? [];
  if (!file) return;
  hideError(elements.uploadError);
  elements.fileUpload.disabled = true;
  elements.sampleButton.disabled = true;
  elements.uploadStatus.textContent = `Reading and decompressing ${file.name} in this browser…`;
  try {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = await decodeGridFile(file.name, bytes);
    const envelopes = parseGridJsonl(text);
    uploadedGridGames = buildGridReplayGames(envelopes);
    if (!uploadedGridGames.length) throw new Error("No game-linked GRID events were found in this file.");
    let maxLineCharacters = 0;
    for (const line of text.split(/\r?\n/)) maxLineCharacters = Math.max(maxLineCharacters, line.length);
    uploadedGridStream = { envelopesRead: envelopes.length, maxLineCharacters };
    elements.uploadGameSelect.replaceChildren(...uploadedGridGames.map((game, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `Game ${game.gameNumber ?? index + 1} · ${game.timeline.length} events`;
      return option;
    }));
    elements.uploadGameLabel.hidden = uploadedGridGames.length < 2;
    elements.uploadGameSelect.value = "0";
    await renderUploadedGridGame();
  } catch (error) {
    uploadedGridGames = [];
    uploadedGridStream = null;
    elements.uploadGameLabel.hidden = true;
    elements.uploadStatus.textContent = "Could not load this GRID file.";
    showError(elements.uploadError, error.message || "Invalid file format.");
  } finally {
    elements.fileUpload.disabled = false;
    elements.sampleButton.disabled = false;
  }
}

async function loadSampleReplay() {
  hideError(elements.uploadError);
  elements.fileUpload.disabled = true;
  elements.sampleButton.disabled = true;
  elements.uploadStatus.textContent = "Loading the synthetic sample replay…";
  try {
    const payload = await request("/sample-replay.json");
    if (!payload.game || !Array.isArray(payload.timeline) || !payload.analysis || !payload.stream) {
      throw new Error("The sample replay has an invalid format.");
    }
    uploadedGridGames = [];
    uploadedGridStream = null;
    elements.uploadGameLabel.hidden = true;
    await renderGridReplay(payload);
    elements.uploadStatus.textContent = "Loaded synthetic sample replay. The 20 events are illustrative only; no match outcome or empirical rate is represented.";
  } catch (error) {
    elements.uploadStatus.textContent = "Could not load the sample replay.";
    showError(elements.uploadError, error.message || "Sample data is unavailable.");
  } finally {
    elements.fileUpload.disabled = false;
    elements.sampleButton.disabled = false;
  }
}

elements.gameSelect.addEventListener("change", renderGameSelection);
elements.includeInvalid.addEventListener("change", () => {
  elements.result.hidden = true;
  hideError(elements.replayError);
  loadGridGames().catch((error) => showError(elements.replayError, error.message));
});
elements.loadGame.addEventListener("click", loadGridReplay);
elements.fileUpload.addEventListener("change", uploadGridFile);
elements.uploadGameSelect.addEventListener("change", renderUploadedGridGame);
elements.sampleButton.addEventListener("click", loadSampleReplay);
elements.detailDialog.addEventListener("close", () => detailReturnFocus?.focus());
elements.replayValidCount.textContent = "Checking local data…";
loadGridReplayStatus();