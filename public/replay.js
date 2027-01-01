import { itemInitials, renderEventCard, resolveEventProvenanceId } from "./history-timeline.mjs";
import { buildUploadedReplay, buildGridReplayGames, decodeGridFile, parseGridJsonl } from "./history-upload.mjs";
import { createReplayPlayback } from "./replay-playback.mjs";
import { appendReplayChart, buildGoldDeltaPoints, buildMajorObjectiveTimings, buildObjectiveTradeData, renderGoldDeltaSvg, renderObjectiveTradeSvg } from "./replay-charts.mjs";
import { formatWilsonRate } from "./wilson.mjs";
import { buildFrames, buildTacticalBriefing, buildWhatWentWrong, coverageReport, dedupeAndSort, parseRecords, summarizeWhatWentWrong } from "./lol-telemetry.mjs";
import { enhanceSliders } from "./slider.js";

const elements = {
  replayDetails: document.querySelector("#grid-replay-details"),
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
  goldChart: document.querySelector("#replay-gold-chart"),
  goldChartEmpty: document.querySelector("#replay-gold-empty"),
  goldChartSource: document.querySelector("#replay-gold-source"),
  objectiveChart: document.querySelector("#replay-objective-chart"),
  objectiveChartEmpty: document.querySelector("#replay-objective-empty"),
  objectiveChartNote: document.querySelector("#replay-objective-note"),
  playTimeline: document.querySelector("#timeline-play"),
  pauseTimeline: document.querySelector("#timeline-pause"),
  stepBackward: document.querySelector("#timeline-step-back"),
  stepForward: document.querySelector("#timeline-step-forward"),
  timelineSpeed: document.querySelector("#timeline-speed"),
  showMistakes: document.querySelector("#show-what-went-wrong"),
  briefingDownload: document.querySelector("#download-tactical-briefing"),
  filterMenu: document.querySelector("#timeline-filter"),
  filterCount: document.querySelector("#timeline-filter-count"),
  scrubber: document.querySelector("#timeline-scrubber"),
  currentTime: document.querySelector("#current-time"),
  totalTime: document.querySelector("#total-time"),
  playbackStatus: document.querySelector("#timeline-playback-status"),
  mistakeOverlay: document.querySelector("#mistake-overlay"),
  mistakeOverlayClose: document.querySelector("#mistake-overlay-close"),
  mistakeOverlayContent: document.querySelector("#mistake-overlay-content"),
  mistakeAnalysis: document.querySelector("#mistake-analysis"),
  mistakeContent: document.querySelector("#mistake-content"),
  whatIfContent: document.querySelector("#what-if-content"),
  escortContent: document.querySelector("#escort-content"),
  winCauseContent: document.querySelector("#win-cause-content"),
  detailDialog: document.querySelector("#replay-detail-dialog"),
  detailTitle: document.querySelector("#replay-detail-title"),
  detailContent: document.querySelector("#replay-detail-content"),
  telemetryAnalysis: document.querySelector("#telemetry-analysis"),
  telemetryGameSelect: document.querySelector("#telemetry-game-select"),
  telemetryGameStats: document.querySelector("#telemetry-game-stats"),
  telemetryCoverage: document.querySelector("#telemetry-coverage"),
  telemetryIntegrity: document.querySelector("#telemetry-integrity"),
  telemetryMcpStatus: document.querySelector("#telemetry-mcp-status"),
  telemetryTeams: document.querySelector("#telemetry-team-analysis"),
  telemetryBriefing: document.querySelector("#telemetry-briefing"),
  telemetryWrong: document.querySelector("#telemetry-wrong"),
  telemetryDownload: document.querySelector("#telemetry-download"),
  coachToggle: document.querySelector("#replay-coach-toggle"),
  analystToggle: document.querySelector("#replay-analyst-toggle"),
  coachVerdict: document.querySelector("#replay-coach-verdict"),
  dominoChain: document.querySelector("#replay-domino-chain"),
  actionPrompts: document.querySelector("#replay-action-prompts"),
  highlights: document.querySelector("#replay-highlights"),
  highlightStrip: document.querySelector("#replay-highlight-strip"),
  highlightTrack: document.querySelector("#replay-highlight-track"),
  highlightsToggle: document.querySelector("#replay-highlights-toggle"),
  fullZstToggle: document.querySelector("#replay-full-zst-toggle"),
  viewModeStatus: document.querySelector("#replay-view-mode-status"),
  fullZstSideFilter: document.querySelector("#full-zst-side-filter"),
  fullZstLaneFilter: document.querySelector("#full-zst-lane-filter"),
  timelineMarkers: document.querySelector("#replay-timeline-markers"),
  timelineMarkerTrack: document.querySelector("#replay-timeline-marker-track"),
};

let gridGames = [];
let uploadedGridGames = [];
let uploadedGridStream = null;
let championCatalog = new Map();
let itemCatalog = new Map();
let detailsCatalogPromise = null;
let detailReturnFocus = null;
let dismissedMistakeIndex = null;
let scrubberTimes = [];
let scrubbing = false;
let resumeAfterScrub = false;
let replayTimeline = [];
let replayCards = new Map();
let replayMistakes = [];
let activeReplayPayload = null;
let hiddenEventCount = 0;
let activeTelemetryPayload = null;
let telemetryGames = [];
let showAllTelemetryWrong = false;
let replayMode = "coach";
const replayViewState = {
  activeGame: null,
  sequenceCursor: null,
  mode: "highlights",
};
const enrichmentCache = new Map();
const ENRICHMENT_CACHE_TTL_MS = 5 * 60 * 1000;
const ENRICHMENT_COOLDOWN_MS = 10 * 1000;
const mcpState = {
  mode: "ready",
  cooldownUntil: 0,
  hasRiotIds: false,
};

const NO_TIMELINE_EVENTS_MESSAGE = "No relevant timeline events were associated with this game ID.";
const EVENT_FILTERS = [
  { key: "draft", selector: "#filter-draft", shown: true, matches: (event) => event.kind === "draft" || /^team-(picked|banned)-character$/.test(event.type) },
  { key: "kills", selector: "#filter-kills", shown: true, matches: (event) => event.kind === "combat" || /^player-(multi)?killed-player$/.test(event.type) },
  { key: "objectives", selector: "#filter-objectives", shown: true, matches: (event) => event.kind === "objective" || /^player-completed-slay/.test(event.type) },
  { key: "levels", selector: "#filter-levels", shown: true, matches: (event) => event.kind === "level" || event.type === "player-completed-increaseLevel" },
  { key: "purchases", selector: "#filter-purchases", shown: false, matches: (event) => event.type === "player-purchased-item" },
  { key: "sells", selector: "#filter-sells", shown: false, matches: (event) => event.type === "player-sold-item" },
  { key: "lost", selector: "#filter-lost", shown: false, matches: (event) => event.type === "player-lost-item" },
];
const filterInputs = new Map(EVENT_FILTERS.map(({ key, selector }) => [key, document.querySelector(selector)]));

export const DEFAULT_EVENT_FILTERS = Object.freeze(Object.fromEntries(EVENT_FILTERS.map(({ key, shown }) => [key, shown])));

const playback = createReplayPlayback({
  getCards: () => elements.timeline.querySelectorAll(".event-card"),
  container: elements.timeline,
  onActiveChange: (change) => {
    renderActiveMistakes(change);
    syncScrubber(change.index);
    syncTimelineMarkers(change.index);
    const sourceIndex = Number(change.card?.dataset?.timelineIndex);
    const event = Number.isFinite(sourceIndex) ? replayTimeline[sourceIndex] : null;
    replayViewState.sequenceCursor = event?.sequenceNumber ?? null;
    syncHighlightCursor();
  },
  onStateChange: updatePlaybackControls,
});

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

function renderReplayCharts(payload) {
  const timeline = Array.isArray(payload.timeline) ? payload.timeline : [];
  const goldPoints = buildGoldDeltaPoints(payload.goldSnapshots, timeline);
  const objectiveData = buildObjectiveTradeData(timeline);
  const goldSvg = renderGoldDeltaSvg(goldPoints, timeline);
  const objectiveSvg = renderObjectiveTradeSvg(objectiveData);

  const goldRendered = appendReplayChart(elements.goldChart, goldSvg);
  elements.goldChartEmpty.hidden = goldRendered;
  elements.goldChartEmpty.textContent = goldRendered
    ? ""
    : "Insufficient Data — at least two complete, simultaneous full-state cumulative team-gold snapshots during the game are required. Player net worth and position tracks are not substituted.";
  elements.goldChartSource.textContent = `Source: ${payload.goldSnapshotSource ?? "full-state cumulative team gold unavailable"}. Gold is synchronized observed data; the displayed win probability is a heuristic logistic transform (not an empirical win rate).`;

  const objectivesRendered = appendReplayChart(elements.objectiveChart, objectiveSvg);
  elements.objectiveChartEmpty.hidden = objectivesRendered;
  elements.objectiveChartEmpty.textContent = objectivesRendered
    ? ""
    : "Insufficient Data — no side-attributed Drake, Grub, or Herald kill events were available in this replay.";
  elements.objectiveChartNote.textContent = `${objectiveData.attributedObjectiveCount} observed side-attributed objective kills; ${objectiveData.unattributedObjectiveCount} recognized kill${objectiveData.unattributedObjectiveCount === 1 ? "" : "s"} with unknown side excluded. Absence from the feed is not a verified zero.`;
}

function updatePlaybackControls(state) {
  elements.playTimeline.disabled = state.playing || state.count < 2 || state.activeIndex >= state.count - 1;
  elements.pauseTimeline.disabled = !state.playing;
  elements.stepBackward.disabled = state.count === 0 || state.activeIndex <= 0;
  elements.stepForward.disabled = state.count === 0 || state.activeIndex >= state.count - 1;
  elements.scrubber.disabled = state.count < 2;
  elements.timelineSpeed.value = String(state.speed);
  elements.showMistakes.setAttribute("aria-pressed", String(state.mistakesVisible));
  elements.showMistakes.textContent = state.mistakesVisible ? "Hide What Went Wrong" : "Show What Went Wrong";

  if (!state.count) {
    elements.playbackStatus.textContent = hiddenEventCount
      ? "Every event in this replay is hidden by the current filters. Tick a box under Filter Events to show events."
      : "Load or upload a replay to enable playback.";
    return;
  }
  const action = state.playing ? "Playing" : "Paused";
  const matchNote = state.matchedMistakeCount
    ? `${state.matchedMistakeCount} timestamp-matched mistake${state.matchedMistakeCount === 1 ? "" : "s"}`
    : "no timestamp-matched mistakes";
  const highlightNote = state.mistakesVisible ? " · mistake highlights on" : "";
  const filterNote = hiddenEventCount ? ` · ${hiddenEventCount} hidden by filters` : "";
  elements.playbackStatus.textContent = `${action} · Event ${state.activeIndex + 1} of ${state.count} · ${state.speed}x · ${matchNote}${highlightNote}${filterNote}`;
}

function setReplayMode(mode) {
  replayMode = mode === "analyst" ? "analyst" : "coach";
  elements.result.dataset.replayMode = replayMode;
  document.documentElement?.dataset && (document.documentElement.dataset.replayMode = replayMode);
  const analyst = replayMode === "analyst";
  elements.coachToggle.setAttribute("aria-pressed", String(!analyst));
  elements.analystToggle.setAttribute("aria-pressed", String(analyst));
  elements.coachToggle.classList.toggle("button-primary", !analyst);
  elements.coachToggle.classList.toggle("button-quiet", analyst);
  elements.analystToggle.classList.toggle("button-primary", analyst);
  elements.analystToggle.classList.toggle("button-quiet", !analyst);
  for (const card of elements.timeline.querySelectorAll?.(".event-card") ?? []) {
    const analystLabel = card.dataset.analystLabel ?? card.getAttribute?.("aria-label") ?? "Timeline event";
    card.dataset.analystLabel = analystLabel;
    if (analyst) {
      card.setAttribute?.("aria-label", analystLabel);
    } else {
      const title = card.querySelector?.(".event-card-title")?.textContent?.trim() || "Observed event";
      card.setAttribute?.("aria-label", `Timeline event: ${title}`);
    }
    for (const technical of card.querySelectorAll?.(".event-card-seq, .event-card-provenance") ?? []) {
      technical.setAttribute("aria-hidden", String(!analyst));
    }
  }
  for (const card of elements.telemetryTeams.querySelectorAll?.(".grid-team-review-card") ?? []) {
    card.dataset.replayMode = replayMode;
  }
}

function setReplayViewMode(mode) {
  replayViewState.mode = mode === "full" ? "full" : "highlights";
  const full = replayViewState.mode === "full";
  elements.result.dataset.replayViewMode = replayViewState.mode;
  document.documentElement?.dataset && (document.documentElement.dataset.replayViewMode = replayViewState.mode);
  elements.highlightsToggle.setAttribute("aria-pressed", String(!full));
  elements.fullZstToggle.setAttribute("aria-pressed", String(full));
  elements.highlightsToggle.classList.toggle("button-primary", !full);
  elements.highlightsToggle.classList.toggle("button-quiet", full);
  elements.fullZstToggle.classList.toggle("button-primary", full);
  elements.fullZstToggle.classList.toggle("button-quiet", !full);
  elements.telemetryTeams.dataset.replayViewMode = replayViewState.mode;
  elements.viewModeStatus.textContent = full
    ? "Full ZST keeps the complete local event sequence available; offscreen cards use browser windowing."
    : "Highlights show coaching cues first. Full ZST keeps the complete local event sequence available.";
  for (const { key, shown } of EVENT_FILTERS) filterInputs.get(key).checked = full ? true : shown;
  if (replayTimeline.length) {
    const sequence = replayViewState.sequenceCursor;
    renderTimeline();
    if (sequence !== null && sequence !== undefined) seekToSequence(sequence);
  }
}

function addCoachLine(container, text, tagName = "li") {
  const line = document.createElement(tagName);
  line.textContent = text;
  container.append(line);
}

function coachText(value) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  return String(value.remediation ?? value.action ?? value.text ?? value.evidence ?? "").trim();
}

function renderCoachBriefing(payload) {
  const game = payload?.game ?? {};
  const analysis = payload?.analysis ?? {};
  const mistakes = Array.isArray(analysis.mistakeAnalysis?.mistakes) ? analysis.mistakeAnalysis.mistakes : [];
  const winner = game.winner?.name
    ?? (game.winnerTeamId !== null && game.winnerTeamId !== undefined
      ? game.teams?.find((team) => String(team.id) === String(game.winnerTeamId))?.name
      : null);
  elements.coachVerdict.textContent = game.outcomeVerified === true
    ? `${winner ?? "The recorded winner"} won in verified match metadata. Start with the observed chain below; it is a review cue, not proof of cause.`
    : "The outcome is unverified. Use the observed event chain to guide film review, then confirm the wave state and TP before acting.";

  elements.dominoChain.replaceChildren();
  for (const mistake of mistakes.slice(0, 3)) {
    const time = gameSeconds(mistake?.timeSec) === null ? "time unavailable" : formatTime(mistake.timeSec);
    const type = String(mistake?.type ?? "review cue").replaceAll("_", " ");
    addCoachLine(elements.dominoChain, `${time} · ${type}: ${formatMistakeEvidence(mistake?.evidence)}`);
  }
  if (!mistakes.length) {
    const guidance = (analysis.situationalGuidance ?? []).map(coachText).filter(Boolean);
    const events = (payload?.timeline ?? []).map((event) => coachText(event?.coachCue ?? event?.label)).filter(Boolean);
    for (const line of [...guidance, ...events].slice(0, 3)) addCoachLine(elements.dominoChain, line);
  }
  if (!elements.dominoChain.children.length) addCoachLine(elements.dominoChain, "No linked coaching cue was available in the observed feed.");

  const actions = [];
  for (const mistake of mistakes) if (coachText(mistake?.remediation)) actions.push(coachText(mistake.remediation));
  for (const team of analysis.byTeam ?? []) {
    for (const opportunity of team.improvementOpportunities ?? []) if (coachText(opportunity)) actions.push(coachText(opportunity));
  }
  const uniqueActions = [...new Set(actions)].slice(0, 4);
  elements.actionPrompts.replaceChildren();
  for (const action of (uniqueActions.length ? uniqueActions : ["Review the first contested wave before committing to the next play."])) {
    addCoachLine(elements.actionPrompts, action);
  }
}

function renderHighlightStrip(timeline) {
  const candidates = timeline.filter((event) => event?.coachCue || ["combat", "objective", "structure", "draft"].includes(event?.kind)).slice(0, 12);
  const events = candidates.length ? candidates : timeline.slice(0, 12);
  elements.highlightTrack.replaceChildren(...events.map((event) => {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "replay-highlight-card";
    marker.setAttribute("data-slider-item", "");
    marker.dataset.highlightSequence = String(event.sequenceNumber ?? "");
    marker.dataset.sequenceNumber = String(event.sequenceNumber ?? "");
    marker.setAttribute("aria-label", `Jump to ${event.label ?? "observed event"} at ${formatTime(event.timeSec)}`);
    const heading = document.createElement("strong");
    heading.textContent = `${formatTime(event.timeSec)} · ${event.kind ?? "event"}`;
    const label = document.createElement("span");
    label.textContent = event.label ?? "Observed event";
    const cue = document.createElement("small");
    cue.textContent = coachText(event.coachCue) || "Review this observed moment.";
    marker.append(heading, label, cue);
    marker.addEventListener("click", () => seekToSequence(event.sequenceNumber));
    return marker;
  }));
  enhanceSliders(elements.highlightStrip);
  syncHighlightCursor();
}

export function filterTimelineEvents(timeline, filters = DEFAULT_EVENT_FILTERS) {
  const shown = { ...DEFAULT_EVENT_FILTERS, ...filters };
  const side = String(shown.side ?? "all").toLocaleLowerCase("en-US");
  const lane = String(shown.lane ?? "all").toLocaleLowerCase("en-US");
  return Array.from(timeline ?? []).filter((event) => {
    if (side !== "all" && String(event?.side ?? "").toLocaleLowerCase("en-US") !== side) return false;
    const eventLane = String(event?.lane ?? event?.role ?? event?.targetRole ?? "").toLocaleLowerCase("en-US");
    if (lane !== "all" && eventLane !== lane) return false;
    return !EVENT_FILTERS.some(({ key, matches }) => !shown[key] && event && matches(event));
  });
}

export function filteredIndexForSource(sourceIndexes, sourceIndex) {
  const count = sourceIndexes?.length ?? 0;
  const target = Number(sourceIndex);
  if (!count || !Number.isFinite(target)) return 0;
  const index = sourceIndexes.findIndex((candidate) => candidate >= target);
  return index < 0 ? count - 1 : index;
}

function readEventFilters() {
  return {
    ...Object.fromEntries(EVENT_FILTERS.map(({ key }) => [key, Boolean(filterInputs.get(key).checked)])),
    side: elements.fullZstSideFilter.value,
    lane: elements.fullZstLaneFilter.value,
  };
}

function gameSeconds(value) {
  if (typeof value === "string" ? value.trim() === "" : typeof value !== "number") return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

export function formatTime(seconds) {
  const value = gameSeconds(seconds);
  if (value === null) return "--:--";
  const whole = Math.floor(value);
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

export function buildScrubberTimes(events) {
  let latest = 0;
  return Array.from(events ?? [], (event) => {
    latest = Math.max(latest, gameSeconds(event?.timeSec) ?? 0);
    return latest;
  });
}

export function scrubberIndexForValue(value, times) {
  const count = times?.length ?? 0;
  if (count < 2) return 0;
  const percent = Number(value);
  const fraction = Number.isFinite(percent) ? Math.max(0, Math.min(percent, 100)) / 100 : 0;
  if (fraction >= 1) return count - 1;
  const total = times[count - 1];
  if (!(total > 0)) return Math.round(fraction * (count - 1));
  const target = fraction * total;
  let index = 0;
  for (let candidate = 1; candidate < count; candidate += 1) {
    if (Math.abs(times[candidate] - target) < Math.abs(times[index] - target)) index = candidate;
  }
  return index;
}

export function scrubberValueForIndex(index, times) {
  const count = times?.length ?? 0;
  if (count < 2) return 0;
  const position = Math.max(0, Math.min(Math.round(Number(index)) || 0, count - 1));
  const total = times[count - 1];
  return Math.round(100 * (total > 0 ? times[position] / total : position / (count - 1)));
}

function syncScrubber(index) {
  const count = scrubberTimes.length;
  const position = Math.max(0, Math.min(Number(index) || 0, count - 1));
  const current = formatTime(count ? scrubberTimes[position] : 0);
  const total = formatTime(count ? scrubberTimes[count - 1] : 0);
  if (!scrubbing) elements.scrubber.value = String(scrubberValueForIndex(position, scrubberTimes));
  elements.currentTime.textContent = current;
  elements.totalTime.textContent = total;
  elements.scrubber.setAttribute("aria-valuetext", count ? `${current} of ${total}, event ${position + 1} of ${count}` : "No replay loaded");
}

function syncTimelineMarkers(index) {
  for (const marker of elements.timelineMarkerTrack.querySelectorAll?.("[data-timeline-marker-index]") ?? []) {
    const active = Number(marker.dataset.timelineMarkerIndex) === Number(index);
    marker.classList.toggle("is-active", active);
    marker.setAttribute("aria-current", String(active));
  }
}

function syncHighlightCursor() {
  for (const highlight of elements.highlightTrack.querySelectorAll?.("[data-highlight-sequence]") ?? []) {
    const active = String(highlight.dataset.highlightSequence) === String(replayViewState.sequenceCursor);
    highlight.classList.toggle("is-active", active);
    highlight.setAttribute("aria-current", String(active));
  }
}

function sourceIndexForSequence(sequenceNumber) {
  return replayTimeline.findIndex((event) => String(event?.sequenceNumber) === String(sequenceNumber));
}

function seekToSequence(sequenceNumber) {
  const sourceIndex = sourceIndexForSequence(sequenceNumber);
  if (sourceIndex < 0) return false;
  const cardIndex = Array.from(elements.timeline.children).findIndex((card) => Number(card.dataset.timelineIndex) === sourceIndex);
  if (cardIndex < 0) return false;
  return playback.seekTo(cardIndex);
}

function seekFromScrubber() {
  if (playback.getState().playing) resumeAfterScrub = true;
  scrubbing = true;
  try {
    playback.seekTo(scrubberIndexForValue(elements.scrubber.value, scrubberTimes));
  } finally {
    scrubbing = false;
  }
}

function finishScrub() {
  if (!resumeAfterScrub) return;
  resumeAfterScrub = false;
  playback.playTimeline();
}

function formatMistakeEvidence(evidenceJson) {
  const empty = "No additional evidence details were recorded.";
  let evidence = evidenceJson;
  if (typeof evidence === "string") {
    try {
      evidence = JSON.parse(evidence);
    } catch {
      return empty;
    }
  }
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) return empty;

  const present = (value) => value !== null && value !== undefined && String(value).trim() !== "";
  const units = (value) => (present(value) && Number.isFinite(Number(value)) ? Math.round(Number(value)) : null);
  const words = (value) => String(value).replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  const eventLabel = (value) => words(String(value)
    .replace(/^(?:player|team|game)-[a-z]+-/, "")
    .replace(/^(?:slay|destroy|kill|take|secure)(?=[A-Z])/, ""));

  if (present(evidence.killerId)) {
    const distance = units(evidence.distanceUnits);
    return distance === null
      ? "Player was killed by an enemy; the distance was not recorded."
      : `Player was killed by an enemy from ${distance} units away.`;
  }
  if (present(evidence.objectiveType)) {
    return `Enemy secured ${eventLabel(evidence.objectiveType) || "an objective"} uncontested.`;
  }
  if (present(evidence.structureType)) {
    const radius = units(evidence.radiusUnits);
    return `Enemy took ${eventLabel(evidence.structureType) || "a structure"} with no defender ${radius === null ? "nearby" : `within ${radius} units`}.`;
  }
  if (units(evidence.observedItemEntries) !== null) {
    const count = units(evidence.observedItemEntries);
    const summary = count === 0
      ? "No items were recorded in the inventory."
      : `Only ${count} distinct item${count === 1 ? " was" : "s were"} recorded in the inventory.`;
    return typeof evidence.note === "string" && evidence.note.trim() ? `${summary} ${evidence.note.trim()}` : summary;
  }

  const details = Object.entries(evidence)
    .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value) && present(value))
    .map(([key, value]) => {
      const label = words(key).toLocaleLowerCase("en-US");
      const text = typeof value === "boolean"
        ? (value ? "yes" : "no")
        : typeof value === "number" ? String(Math.round(value * 10) / 10) : value.trim();
      return `${label.charAt(0).toLocaleUpperCase("en-US")}${label.slice(1)}: ${text}`;
    });
  return details.length ? `${details.join("; ")}.` : empty;
}

function provenanceLabel(mistake) {
  const provenance = mistake?.provenance;
  if (provenance?.kind === "event") {
    const sourceId = resolveEventProvenanceId(provenance, activeReplayPayload?.timeline ?? replayTimeline);
    return sourceId ?? "Unavailable (source event not found)";
  }
  if (provenance?.kind === "snapshot") {
    let hash = 2166136261;
    for (const character of String(provenance.playerId ?? "unknown")) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    const snapshotType = provenance.snapshot === "minute-25-inventory" ? "INV25" : "FINAL";
    const time = provenance.timeSec !== null && provenance.timeSec !== undefined
      && Number.isFinite(Number(provenance.timeSec)) ? Math.round(Number(provenance.timeSec)) : "unknown";
    const id = `SN-${snapshotType}-${time}-${(hash >>> 0).toString(36)}`;
    const description = snapshotType === "INV25" ? "minute-25 inventory snapshot" : "final-inventory proxy";
    return `${id} (${description})`;
  }
  return "Unavailable (no source reference)";
}

function formatBriefingMetric(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(value).toLocaleString("en-US")
    : "Unverified / absent in feed";
}

function briefingEnrichmentLabel(enrichment) {
  if (!enrichment || enrichment.hasRiotIds === undefined) return "GRID parsed · enrichment state unavailable";
  if (!enrichment.hasRiotIds) return "GRID parsed · No Riot ID (optional MCP lookup unavailable)";
  if (enrichment.mode === "not_configured") return "GRID parsed · Riot IDs detected, but optional MCP lookup is not configured";
  if (enrichment.mode === "cooldown") return "GRID parsed · Riot IDs detected; optional MCP lookup is rate-limited and respects Retry-After";
  if (enrichment.cachedCount > 0) return `GRID parsed · ${enrichment.cachedCount} cached MCP enrichment result(s); lookup remains click-only`;
  return "GRID parsed · Riot IDs detected; optional MCP lookup is click-only and has not been requested";
}

function generateTacticalBriefing(data) {
  const game = data?.game ?? {};
  const markdownText = (value) => String(value ?? "Unavailable")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/([\\`*_{}\[\]()!<>|])/g, "\\$1");
  const teams = Array.isArray(game.teams)
    ? game.teams.map((team) => String(team?.name ?? "").trim()).filter(Boolean)
    : [];
  const winnerTeamId = game.winnerTeamId ?? game.winner?.id;
  const winnerTeam = winnerTeamId !== null && winnerTeamId !== undefined && Array.isArray(game.teams)
    ? game.teams.find((team) => String(team?.id) === String(winnerTeamId))
    : null;
  const winner = game.outcomeVerified === true
    ? game.winner?.name ?? winnerTeam?.name ?? "Winner unavailable"
    : "Unverified";
  const mistakes = Array.isArray(data?.mistakes) ? data.mistakes.slice(0, 3) : [];
  const telemetry = data?.telemetry ?? null;
  const telemetryIssues = telemetry?.wrong?.visibleIssues ?? telemetry?.wrong?.groupedIssues ?? telemetry?.wrong?.issues ?? [];
  const mistakeLines = mistakes.length
    ? mistakes.map((mistake) => {
      const time = gameSeconds(mistake?.timeSec) === null ? "Time unavailable" : formatTime(mistake.timeSec);
      const type = String(mistake?.type ?? "Review cue").replaceAll("_", " ");
      return `- ${time} · ${markdownText(type)}: ${markdownText(formatMistakeEvidence(mistake?.evidence))}`;
    })
    : telemetryIssues.length
      ? telemetryIssues.slice(0, 3).map((issue) => `- Rule-based GRID cue${issue?.side ? ` (${markdownText(issue.side)})` : ""}: ${markdownText(issue?.label ?? "Observed rule condition.")}`)
      : [telemetry?.frames?.length || data?.timeline?.length
        ? "- No rule-based mistake cue was generated from the parsed replay feed."
        : "- Unverified: no mistake evidence was present in the feed."];
  const objectives = Array.isArray(data?.objectiveTimings) ? data.objectiveTimings : [];
  const objectiveLines = objectives.length
    ? objectives.map((objective) => `- ${formatTime(objective.timeSec)} — ${markdownText(objective.label)}`)
    : [data?.timeline?.length
      ? "- No Drake or Baron event was observed in the parsed timeline."
      : "- Unverified: no Drake or Baron timing was present in the feed."];
  const frames = Array.isArray(telemetry?.frames) ? telemetry.frames : [];
  const lastFrame = frames.at(-1);
  const metricForSide = (side, key) => {
    const values = (lastFrame?.players ?? [])
      .filter((player) => player?.side === side && typeof player?.[key] === "number" && Number.isFinite(player[key]))
      .map((player) => player[key]);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const sideMetrics = ["blue", "red"].map((side) => ({
    side,
    gold: metricForSide(side, "money"),
    netWorth: metricForSide(side, "netWorth"),
    loadout: metricForSide(side, "loadoutValue"),
  }));
  const blue = sideMetrics[0];
  const red = sideMetrics[1];
  const metricDelta = (key) => blue[key] === null || red[key] === null ? null : blue[key] - red[key];
  const hasStructureEvents = frames.some((frame) => frame.events?.some((event) => event.kind === "structure"));
  const coverage = telemetry?.coverage;
  const coordinateCoverage = typeof coverage?.coordinateCoveragePct === "number" && Number.isFinite(coverage.coordinateCoveragePct)
    ? `${formatBriefingMetric(coverage.coordinateCoveragePct)}%`
    : "Unverified / absent in feed";
  const coverageLines = frames.length
    ? [
      `- Parsed GRID frames: ${frames.length} · sequences ${markdownText(frames[0]?.sequenceNumber)}–${markdownText(frames.at(-1)?.sequenceNumber)}.`,
      `- Player coordinate coverage: ${coordinateCoverage} · observed samples ${formatBriefingMetric(coverage?.observedSamples)} of ${formatBriefingMetric(coverage?.playerSamples)}.`,
      `- Sequence gaps: ${formatBriefingMetric(coverage?.sequenceGaps?.length)}.`,
    ]
    : data?.timeline?.length
      ? [`- Parsed replay events: ${data.timeline.length} · sequences ${markdownText(data.timeline[0]?.sequenceNumber)}–${markdownText(data.timeline.at(-1)?.sequenceNumber)}.`]
      : ["- Parsed feed coverage: Unverified / absent in feed."];
  const sideLines = frames.length
    ? sideMetrics.map(({ side, gold, netWorth, loadout }) => `- ${side.toLocaleUpperCase("en-US")}: gold ${formatBriefingMetric(gold)} · net worth ${formatBriefingMetric(netWorth)} · loadout ${formatBriefingMetric(loadout)} · structures lost ${hasStructureEvents ? formatBriefingMetric(telemetry?.briefing?.structuresLost?.[side]) : "Unverified / absent in feed"}.`)
    : ["- Blue/Red side snapshots: Unverified / absent in feed."];
  const deltaLines = frames.length
    ? [
      `- Blue minus Red deltas: gold ${formatBriefingMetric(metricDelta("gold"))} · net worth ${formatBriefingMetric(metricDelta("netWorth"))} · loadout ${formatBriefingMetric(metricDelta("loadout"))}.`,
    ]
    : [];

  return [
    "# Tactical Briefing",
    "",
    "## Match Info",
    `- Teams: ${markdownText(teams.length ? teams.join(" vs ") : "Unavailable")}`,
    `- Winner: ${markdownText(winner)}`,
    "",
    "## Top 3 Mistakes",
    ...mistakeLines,
    "",
    "## Key Objective Timings",
    ...objectiveLines,
    "",
    "## Parsed Feed Coverage",
    ...coverageLines,
    "",
    "## Side Snapshot",
    ...sideLines,
    ...deltaLines,
    "",
    "## Enrichment Status",
    `- ${markdownText(briefingEnrichmentLabel(data?.enrichment))}.`,
    "",
    "## Coach's Note",
    "Use these event cues to guide film review, not as proof of cause. GRID event absence is not evidence that an event did not happen.",
    "",
  ].join("\n");
}

function downloadMarkdownFile(markdown, platform) {
  const blob = new platform.Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const objectUrl = platform.URL.createObjectURL(blob);
  const link = platform.document.createElement("a");
  link.href = objectUrl;
  link.download = "tactical-briefing.md";
  link.hidden = true;
  platform.document.body.append(link);
  link.click();
  link.remove();
  (platform.setTimeout ?? setTimeout)(() => platform.URL.revokeObjectURL(objectUrl), 0);
}

function downloadTacticalBriefing() {
  if (!activeReplayPayload) return;
  const analysis = activeReplayPayload.analysis?.mistakeAnalysis;
  const telemetry = telemetryGames.find((entry) => String(entry.gameId) === String(activeReplayPayload.game?.gameId)) ?? null;
  const cachedCount = [...enrichmentCache.values()].filter((entry) => entry?.payload && entry.expiresAt > Date.now()).length;
  const markdown = generateTacticalBriefing({
    game: activeReplayPayload.game,
    mistakes: analysis?.mistakes ?? [],
    objectiveTimings: buildMajorObjectiveTimings(activeReplayPayload.timeline),
    timeline: activeReplayPayload.timeline,
    telemetry,
    enrichment: { ...mcpState, cachedCount },
  });
  downloadMarkdownFile(markdown, { document, Blob, URL });
}

function renderActiveMistakes({ index, mistakes }) {
  if (!mistakes?.length) {
    dismissedMistakeIndex = null;
    elements.mistakeOverlay.hidden = true;
    return;
  }
  if (dismissedMistakeIndex === index) {
    elements.mistakeOverlay.hidden = true;
    return;
  }

  elements.mistakeOverlayContent.replaceChildren(...mistakes.map((mistake) => {
    const item = document.createElement("section");
    item.className = "mistake-overlay-item";
    const heading = document.createElement("strong");
    heading.textContent = `${String(mistake.type ?? "Review cue").replaceAll("_", " ")} · ${formatTime(mistake.timeSec)} · ${mistake.role ?? "role unavailable"} · ${mistake.confidence ?? "confidence unavailable"} confidence`;
    const evidence = document.createElement("p");
    evidence.textContent = `Observed evidence: ${formatMistakeEvidence(mistake.evidence)}`;
    const provenance = document.createElement("p");
    provenance.textContent = `Provenance: ${provenanceLabel(mistake)}`;
    const remediation = document.createElement("p");
    remediation.textContent = `Review suggestion: ${mistake.remediation ?? "Review the surrounding timeline events."}`;
    item.append(heading, evidence, provenance, remediation);
    return item;
  }));
  elements.mistakeOverlay.hidden = false;
}

function playTimeline() {
  playback.playTimeline();
}

function pauseTimeline() {
  playback.pauseTimeline();
}

function stepForward() {
  playback.stepForward();
}

function stepBackward() {
  playback.stepBackward();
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
    if (line instanceof Node) return line;
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    return paragraph;
  }));
  detailReturnFocus = trigger;
  elements.detailDialog.showModal();
}

function renderItemDetailIcon(item) {
  const initials = () => {
    const placeholder = document.createElement("span");
    placeholder.className = "replay-detail-item-icon replay-detail-item-initials";
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.textContent = itemInitials(item?.name);
    return placeholder;
  };
  if (!item?.iconUrl) return initials();
  const image = document.createElement("img");
  image.className = "replay-detail-item-icon";
  image.src = item.iconUrl;
  image.alt = "";
  image.width = 48;
  image.height = 48;
  image.onerror = () => {
    image.onerror = null;
    image.hidden = true;
    image.after(initials());
  };
  return image;
}

function renderItemDescription(item) {
  if (!item?.descriptionHtml) return null;
  const description = document.createElement("p");
  description.className = "replay-detail-item-description";
  description.innerHTML = item.descriptionHtml;
  return description;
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
    elements.replayDetails.open = Boolean(status.available);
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
    elements.replayDetails.open = true;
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
      const time = gameSeconds(mistake.timeSec) === null ? "" : ` · ${formatTime(mistake.timeSec)}`;
      heading.textContent = `${String(mistake.type).replaceAll("_", " ")}${time} · ${mistake.role ?? "role unavailable"} · ${mistake.confidence} confidence`;
      const evidence = document.createElement("p");
      evidence.textContent = `Observed evidence: ${formatMistakeEvidence(mistake.evidence)}`;
      const provenance = document.createElement("p");
      provenance.textContent = `Provenance: ${provenanceLabel(mistake)}`;
      const remediation = document.createElement("p");
      remediation.textContent = `Remediation: ${mistake.remediation}`;
      item.append(heading, evidence, provenance, remediation);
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
        const hasVerifiedCounts = Number.isInteger(alternative.wins) && Number.isInteger(alternative.sampleSize);
        const winRate = hasVerifiedCounts
          ? `${formatWilsonRate(alternative.wins, alternative.sampleSize)} empirical wins`
          : "empirical win rate unavailable (verified counts missing)";
        const smallSample = hasVerifiedCounts && alternative.sampleSize < 5 ? " · Small Sample" : "";
        option.textContent = `${alternative.champion}: ${alternative.frequency} similar-slot pick${alternative.frequency === 1 ? "s" : ""} · ${winRate} · n=${alternative.sampleSize ?? "unavailable"}${smallSample} · ${alternative.source ?? "empirical"}`;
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

function formatCauseEvidence(evidence) {
  if (!evidence || typeof evidence !== "object") return "No additional evidence recorded.";
  const parts = [];
  for (const [key, value] of Object.entries(evidence)) {
    if (value === null || value === undefined || value === "") continue;
    const label = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    parts.push(`${label}: ${typeof value === "object" ? `${Object.keys(value).length} entries` : value}`);
  }
  return parts.length ? parts.join(" · ") : "No additional evidence recorded.";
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
      item.append(textNode("span", `${String(cause.type).replaceAll("_", " ")}${displayed} · ${formatCauseEvidence(cause.evidence)}`));
      if (cause.evidence && typeof cause.evidence === "object" && Object.keys(cause.evidence).length > 0) {
        const inspect = document.createElement("details");
        inspect.className = "telemetry-json-drawer";
        inspect.append(textNode("summary", "Inspect JSON"), textNode("code", JSON.stringify(cause.evidence)));
        item.append(inspect);
      }
      list.append(item);
    }
    section.append(list);
  }
  elements.winCauseContent.append(section);
}

function textNode(tag, text, className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const CHAMPION_ALIASES = new Map([
  ["wukong", "MonkeyKing"], ["monkeyking", "MonkeyKing"], ["chogath", "Chogath"],
  ["khazix", "Khazix"], ["velkoz", "Velkoz"], ["drmundo", "DrMundo"],
  ["jarvaniv", "JarvanIV"], ["leesin", "LeeSin"], ["masteryi", "MasterYi"],
  ["xinzhao", "XinZhao"], ["aurelionsol", "AurelionSol"], ["belveth", "Belveth"],
  ["kogmaw", "KogMaw"], ["reksai", "RekSai"], ["missfortune", "MissFortune"],
  ["twistedfate", "TwistedFate"], ["nunuandwillump", "Nunu"], ["nunuwillump", "Nunu"],
  ["renataglasc", "Renata"], ["ksante", "KSante"], ["leblanc", "Leblanc"], ["kaisa", "Kaisa"],
]);

function championKey(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function championIcon(name) {
  const label = String(name ?? "").trim();
  const key = championKey(label);
  const catalogMatch = getChampion(label);
  const ddragonName = ["", "unknown", "un", "none", "n/a", "na"].includes(key)
    ? ""
    : (CHAMPION_ALIASES.get(key) ?? label.replace(/[^A-Za-z0-9]/g, ""));
  const src = catalogMatch?.squareIconUrl
    ?? (ddragonName ? `https://ddragon.leagueoflegends.com/cdn/14.24.1/img/champion/${encodeURIComponent(ddragonName)}.png` : "");
  const wrap = document.createElement("span");
  wrap.className = "telemetry-champion-icon";
  wrap.title = label ? `Champion: ${catalogMatch?.displayName ?? label}` : "Champion is not mapped in the GRID feed";
  if (!src) {
    wrap.append(textNode("span", "—", "champion-icon-placeholder"));
    wrap.title = "No champ in feed";
    return wrap;
  }
  const image = document.createElement("img");
  image.alt = catalogMatch?.displayName ?? label;
  image.loading = "lazy";
  image.decoding = "async";
  image.src = src;
  image.onerror = () => {
    image.remove();
    wrap.title = `${label || "Unknown champion"} is not mapped to a Data Dragon portrait`;
    wrap.append(textNode("span", label ? label.slice(0, 2).toUpperCase() : "—", "champion-icon-placeholder"));
  };
  wrap.append(image);
  return wrap;
}

function renderDraftStrip(container, title, values) {
  const section = document.createElement("div");
  section.className = "telemetry-draft-strip";
  section.append(textNode("strong", title));
  for (const side of ["blue", "red"]) {
    const sideNode = document.createElement("div");
    sideNode.className = `telemetry-draft-side telemetry-${side}`;
    sideNode.append(textNode("span", side.toUpperCase()));
    const list = values?.[side] ?? [];
    if (!list.length) sideNode.append(textNode("em", "Not in GRID feed"));
    for (const name of list) {
      const chip = document.createElement("span");
      chip.className = "telemetry-champion-chip";
      chip.append(championIcon(name), textNode("small", name));
      sideNode.append(chip);
    }
    section.append(sideNode);
  }
  container.append(section);
}

function renderTelemetryBriefing(briefing) {
  const root = elements.telemetryBriefing;
  root.replaceChildren();
  renderDraftStrip(root, "PICKS", briefing.draft?.pick);
  renderDraftStrip(root, "BANS", briefing.draft?.ban);
  const counts = document.createElement("div");
  counts.className = "telemetry-summary-grid";
  for (const side of ["blue", "red"]) counts.append(textNode("span", `${side.toUpperCase()} structures lost: ${briefing.structuresLost?.[side] ?? "Not in GRID feed"}`));
  for (const entry of briefing.dominantSectors ?? []) counts.append(textNode("span", `${entry.side.toUpperCase()} sector: ${entry.sector ?? "Not in GRID feed"}`));
  root.append(counts, textNode("h5", "Checkpoint deltas"));
  const table = document.createElement("table");
  table.className = "telemetry-checkpoints";
  table.innerHTML = "<thead><tr><th>Checkpoint</th><th>Gold Δ</th><th>Net worth Δ</th><th>Alive Δ</th></tr></thead>";
  const body = document.createElement("tbody");
  for (const checkpoint of briefing.checkpoints ?? []) {
    const row = document.createElement("tr");
    for (const value of [`${Math.round(checkpoint.fraction * 100)}%`, checkpoint.goldDelta, checkpoint.netWorthDelta, checkpoint.aliveDelta]) row.append(textNode("td", String(value ?? "Not in GRID feed")));
    body.append(row);
  }
  table.append(body);
  root.append(table);
}

function renderTelemetryWrong(wrong) {
  const root = elements.telemetryWrong;
  root.replaceChildren();
  const summary = summarizeWhatWentWrong(wrong, { limit: 6 });
  if (!summary.groupedIssues.length) {
    root.append(textNode("p", "No rule-based finding met its observed threshold."));
    return;
  }
  const visible = showAllTelemetryWrong ? summary.groupedIssues : summary.visibleIssues;
  const header = document.createElement("div");
  header.className = "telemetry-wrong-summary";
  header.append(textNode("span", `Showing ${visible.length} of ${summary.groupedIssues.length} grouped findings (${summary.totalRawIssues} total)`));
  if (summary.sequenceGapCount > 0) {
    header.append(textNode("span", `${summary.sequenceGapCount} sequence gap(s) in Feed Integrity`, "telemetry-gap-note"));
  }
  root.append(header);

  for (const issue of visible) {
    const card = document.createElement("article");
    card.className = `telemetry-issue-card telemetry-severity-${issue.severity}`;
    const badgeRow = document.createElement("div");
    badgeRow.className = "telemetry-issue-badges";
    badgeRow.append(textNode("strong", `${issue.severity.toUpperCase()} · ${issue.ruleId ?? "rule-based finding"}`, "telemetry-rule-badge"));
    if (issue.count > 1) {
      badgeRow.append(textNode("span", `${issue.count}x`, "telemetry-count-badge"));
    }
    card.append(badgeRow);
    card.append(textNode("p", issue.label ?? "Observed rule condition."));
    card.append(textNode("span", `${issue.side ?? issue.playerId ?? "match"} · ${issue.metric?.name ?? "metric"}: ${issue.metric?.value ?? "Not in GRID feed"} vs ${issue.threshold?.name ?? "threshold"}: ${issue.threshold?.value ?? "Not in GRID feed"}`, "telemetry-metric-pill"));
    if (issue.fallbackReason) card.append(textNode("small", issue.fallbackReason));
    const inspect = document.createElement("details");
    inspect.className = "telemetry-json-drawer";
    inspect.append(
      textNode("summary", issue.count > 1 ? `Inspect JSON (${issue.count} events)` : "Inspect JSON"),
      textNode("code", JSON.stringify(issue.count > 1 ? issue.items : issue)),
    );
    card.append(inspect);
    root.append(card);
  }

  if (summary.hiddenCount > 0) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "button button-quiet telemetry-show-all";
    toggle.textContent = showAllTelemetryWrong
      ? "Show top 6"
      : `Show all (${summary.groupedIssues.length})`;
    toggle.addEventListener("click", () => {
      showAllTelemetryWrong = !showAllTelemetryWrong;
      renderTelemetryWrong(wrong);
    });
    root.append(toggle);
  }
}

function renderTelemetryIntegrity(coverage) {
  const root = elements.telemetryIntegrity;
  root.replaceChildren();
  const gaps = coverage.sequenceGaps ?? [];
  const totalMissing = gaps.reduce((sum, gap) => sum + (Number(gap.missing) || 0), 0);
  const note = gaps.length
    ? `${gaps.length} sequence gap${gaps.length === 1 ? "" : "s"} detected (${totalMissing} missing); timeline continuity may be incomplete.`
    : "No sequence gaps detected in the processed GRID feed.";
  root.append(textNode("strong", "FEED INTEGRITY"), textNode("span", note));
  if (gaps.length > 0) {
    const details = document.createElement("details");
    details.className = "telemetry-integrity-details";
    details.append(textNode("summary", `View gaps (${gaps.length})`));
    const list = document.createElement("ul");
    for (const gap of gaps.slice(0, 12)) {
      list.append(textNode("li", `Seq ${gap.afterSequence} → ${gap.beforeSequence} (${gap.missing} missing)`));
    }
    if (gaps.length > 12) {
      list.append(textNode("li", `…and ${gaps.length - 12} more gap(s)`));
    }
    details.append(list);
    root.append(details);
  }
  root.classList.toggle("telemetry-integrity-warning", gaps.length > 0);
}

function updateMcpStatusBar() {
  const root = elements.telemetryMcpStatus;
  if (!root) return;
  root.replaceChildren();
  const now = Date.now();
  const cachedCount = [...enrichmentCache.values()].filter((entry) => entry?.payload && entry.expiresAt > now).length;
  let pillText = "Ready · Click Enrich";
  let pillClass = "telemetry-mcp-pill";

  if (mcpState.cooldownUntil > now) {
    const remaining = Math.max(1, Math.ceil((mcpState.cooldownUntil - now) / 1000));
    pillText = `Cooldown (${remaining}s)`;
    pillClass += " is-cooldown";
  } else if (mcpState.mode === "not_configured") {
    pillText = "GRID parsed · Optional MCP unavailable (not configured)";
    pillClass += " is-disabled";
  } else if (!mcpState.hasRiotIds) {
    pillText = "GRID parsed · No Riot ID (optional MCP lookup unavailable)";
    pillClass += " is-disabled";
  } else if (cachedCount > 0 || mcpState.mode === "configured") {
    pillText = `Configured · Cached (${cachedCount})`;
    pillClass += " is-cached";
  }

  root.append(
    textNode("strong", "RIOT MCP"),
    textNode("span", pillText, pillClass),
    textNode("span", "Click-triggered · read-only · cached · respects Retry-After", "telemetry-mcp-note"),
  );
}

function gameCatalogLabel(entry, index) {
  const sides = ["blue", "red"].map((side) => {
    const player = entry.frames.at(-1)?.players.find((candidate) => candidate.side === side && candidate.name);
    return player?.name ?? side.toUpperCase();
  });
  return `Game ${index + 1} · ${sides.join(" vs ")} · ${entry.frames.length} frames`;
}

function parseMcpToolError(payload, response) {
  const rawText = payload?.error?.message ?? payload?.result?.content?.[0]?.text ?? "";
  let parsed = null;
  if (typeof rawText === "string" && rawText.trim().startsWith("{")) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }
  const headerRetry = Number(response?.headers?.get?.("Retry-After"));
  const retryAfterSeconds = Number.isFinite(Number(parsed?.retryAfterSeconds))
    ? Number(parsed.retryAfterSeconds)
    : (Number.isFinite(headerRetry) && headerRetry > 0 ? headerRetry : null);
  return {
    code: parsed?.error ?? null,
    message: parsed?.message ?? (rawText || "Riot MCP request failed"),
    retryAfterSeconds,
  };
}

async function enrichPlayer(player, button, status) {
  const key = `${player.id}:${player.name ?? ""}`;
  const now = Date.now();
  const cached = enrichmentCache.get(key);
  if (cached?.payload && cached.expiresAt > now) {
    status.textContent = "Cached · MCP loaded";
    updateMcpStatusBar();
    return;
  }
  const activeCooldown = Math.max(mcpState.cooldownUntil, cached?.cooldownUntil ?? 0);
  if (activeCooldown > now) {
    const remaining = Math.max(1, Math.ceil((activeCooldown - now) / 1000));
    status.textContent = `Cooldown ${remaining}s`;
    updateMcpStatusBar();
    return;
  }
  const match = String(player.name ?? "").match(/^\s*(.+?)\s*#\s*([A-Za-z0-9]{3,5})\s*$/);
  if (!match) {
    status.textContent = "GRID parsed · No Riot ID (optional MCP lookup unavailable)";
    updateMcpStatusBar();
    return;
  }
  const [, gameName, tagLine] = match;
  button.disabled = true;
  status.textContent = "Requesting Riot MCP…";
  try {
    const response = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: key, method: "tools/call", params: { name: "riot_account_by_riot_id", arguments: { region: "americas", gameName, tagLine } } }) });
    const payload = await response.json();
    if (!response.ok || payload.error || payload.result?.isError) {
      const err = parseMcpToolError(payload, response);
      if (err.code === "not_configured") {
        mcpState.mode = "not_configured";
        status.textContent = "GRID only · MCP unconfigured";
        enrichmentCache.set(key, { cooldownUntil: now + ENRICHMENT_COOLDOWN_MS });
        return;
      }
      if (err.code === "rate_limited" || response.status === 429) {
        const waitMs = Math.max((err.retryAfterSeconds ?? 10) * 1000, ENRICHMENT_COOLDOWN_MS);
        mcpState.mode = "cooldown";
        mcpState.cooldownUntil = now + waitMs;
        enrichmentCache.set(key, { cooldownUntil: now + waitMs });
        status.textContent = `Cooldown ${Math.ceil(waitMs / 1000)}s`;
        return;
      }
      throw new Error(err.message);
    }
    enrichmentCache.set(key, { payload: payload.result, expiresAt: now + ENRICHMENT_CACHE_TTL_MS, cooldownUntil: 0 });
    mcpState.mode = "configured";
    status.textContent = "Cached · MCP loaded";
  } catch (error) {
    status.textContent = error.message || "Riot MCP unavailable";
    enrichmentCache.set(key, { cooldownUntil: now + ENRICHMENT_COOLDOWN_MS });
  } finally {
    button.disabled = false;
    updateMcpStatusBar();
  }
}

function renderTelemetryGame(game, games) {
  showAllTelemetryWrong = false;
  elements.telemetryGameStats.textContent = `${games.length} game${games.length === 1 ? "" : "s"} · ${game.frames.length} frames · ${game.gameId}`;
  elements.telemetryCoverage.textContent = `Coverage: ${game.coverage.coordinateCoveragePct}% coordinates · ${game.coverage.sequenceGaps.length} sequence gap(s) · ${game.coverage.missingCoords} missing player samples. Missing fields are shown as N/A in feed.`;
  renderTelemetryIntegrity(game.coverage);
  elements.telemetryTeams.replaceChildren();
  const lastFrame = game.frames.at(-1);
  let anyRiotId = false;
  const now = Date.now();
  for (const side of ["blue", "red"]) {
    const players = lastFrame?.players.filter((player) => player.side === side) ?? [];
    const card = document.createElement("article");
    card.className = "grid-team-review-card";
    card.dataset.teamSide = side;
    card.dataset.replayGame = String(game.gameId ?? "");
    card.dataset.replayMode = replayMode;
    card.dataset.replayViewMode = replayViewState.mode;
    const value = (key) => players.some((player) => typeof player[key] === "number")
      ? players.reduce((sum, player) => sum + (player[key] ?? 0), 0)
      : "N/A in feed";
    const hasStructures = game.frames.some((frame) => frame.events?.some((event) => event.kind === "structure"));
    const structures = hasStructures ? (game.briefing.structuresLost[side] ?? 0) : "N/A in feed";
    card.append(textNode("h4", `${side.toLocaleUpperCase("en-US")} side`), textNode("p", `Kills/deaths: Not in GRID feed · Structures/objectives: ${structures}`), textNode("p", `Gold: ${value("money")} · Net worth: ${value("netWorth")}`), textNode("p", `CS: Not in GRID feed · Items/loadout: ${value("loadoutValue")} · Levels: ${value("level")}`));
    for (const player of players) {
      const row = document.createElement("div");
      row.className = "telemetry-player-row";
      const name = player.name ?? player.id ?? "Unknown player";
      row.append(championIcon(player.champion), textNode("span", name, "telemetry-player-name"));
      const actions = document.createElement("span");
      actions.className = "telemetry-player-actions";
      const status = textNode("small", "GRID parsed", "telemetry-player-status");
      const hasRiotId = /^\s*.+?\s*#\s*[A-Za-z0-9]{3,5}\s*$/.test(String(player.name ?? ""));
      const cacheKey = `${player.id}:${player.name ?? ""}`;
      const cached = enrichmentCache.get(cacheKey);
      if (hasRiotId) {
        anyRiotId = true;
        const enrich = document.createElement("button");
        enrich.type = "button";
        enrich.className = "button button-quiet telemetry-enrich-btn";
        enrich.textContent = "Enrich";
        enrich.title = "Request optional Riot MCP account enrichment";
        if (cached?.payload && cached.expiresAt > now) {
          status.textContent = "Cached · MCP loaded";
        } else if (Math.max(mcpState.cooldownUntil, cached?.cooldownUntil ?? 0) > now) {
          const remaining = Math.max(1, Math.ceil((Math.max(mcpState.cooldownUntil, cached?.cooldownUntil ?? 0) - now) / 1000));
          status.textContent = `Cooldown ${remaining}s`;
        } else {
          status.textContent = "Riot ID ready";
        }
        enrich.addEventListener("click", () => enrichPlayer(player, enrich, status));
        actions.append(enrich);
      } else {
        status.textContent = "GRID parsed · No Riot ID (optional MCP lookup unavailable)";
      }
      actions.append(status);
      row.append(actions);
      card.append(row);
    }
    elements.telemetryTeams.append(card);
  }
  mcpState.hasRiotIds = anyRiotId;
  if (!anyRiotId && mcpState.mode !== "not_configured") mcpState.mode = "no_ids";
  else if (anyRiotId && mcpState.mode === "no_ids") mcpState.mode = "ready";
  updateMcpStatusBar();
  renderTelemetryBriefing(game.briefing);
  renderTelemetryWrong(game.wrong);
}

function renderTelemetryUnavailable(message) {
  elements.telemetryGameSelect.value = "";
  elements.telemetryTeams.replaceChildren();
  elements.telemetryGameStats.textContent = message;
  elements.telemetryCoverage.textContent = "Coverage: Unverified / absent in feed for the active replay.";
  elements.telemetryIntegrity.replaceChildren();
  elements.telemetryIntegrity.append(textNode("strong", "FEED INTEGRITY"), textNode("span", "No matching parsed GRID telemetry was found."));
  elements.telemetryBriefing.replaceChildren();
  elements.telemetryWrong.replaceChildren();
  mcpState.hasRiotIds = false;
  if (mcpState.mode !== "not_configured") mcpState.mode = "no_ids";
  updateMcpStatusBar();
}

function renderTelemetryAnalysis(records) {
  const grouped = new Map();
  for (const record of dedupeAndSort(records)) {
    if (!record.gameId) continue;
    const list = grouped.get(record.gameId) ?? [];
    list.push(record);
    grouped.set(record.gameId, list);
  }
  const games = [...grouped.entries()].map(([gameId, gameRecords]) => {
    const frames = buildFrames(gameRecords);
    return { gameId, frames, coverage: coverageReport(frames), briefing: buildTacticalBriefing(frames), wrong: buildWhatWentWrong(frames) };
  });
  telemetryGames = games;
  activeTelemetryPayload = { source: "GRID telemetry", games };
  elements.telemetryAnalysis.hidden = games.length === 0;
  if (!games.length) return;
  elements.telemetryGameSelect.replaceChildren(...games.map((entry, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = gameCatalogLabel(entry, index);
    return option;
  }));
  renderTelemetryGame(games[0], games);
}

function downloadTelemetryBriefing() {
  if (!activeTelemetryPayload) return;
  const blob = new Blob([JSON.stringify(activeTelemetryPayload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.download = "tactical-briefing.json";
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

window.C9HistoryAnalysis = Object.freeze({ renderMistakeAnalysis, renderWinCauses, renderWhatIf, renderEscort });

async function renderGridReplay(payload) {
  dismissedMistakeIndex = null;
  resumeAfterScrub = false;
  playback.reset();
  await loadDetailsCatalogs();
  const { game, analysis = {}, timeline = [], stream = {} } = payload;
  activeReplayPayload = payload;
  replayViewState.activeGame = game?.gameId ?? null;
  replayViewState.sequenceCursor = timeline[0]?.sequenceNumber ?? null;
  if (Array.isArray(payload.telemetryRecords)) renderTelemetryAnalysis(payload.telemetryRecords);
  const activeTelemetryGame = telemetryGames.find((entry) => String(entry.gameId) === String(game?.gameId));
  if (activeTelemetryGame) {
    const telemetryIndex = telemetryGames.indexOf(activeTelemetryGame);
    elements.telemetryGameSelect.value = String(telemetryIndex);
    renderTelemetryGame(activeTelemetryGame, telemetryGames);
  } else if (telemetryGames.length) {
    renderTelemetryUnavailable("No parsed GRID telemetry matches the active replay game.");
  }
  elements.briefingDownload.disabled = false;
  const mistakeAnalysis = analysis.mistakeAnalysis ?? null;
  elements.result.hidden = false;
  elements.resultTitle.textContent = `${(game.teams ?? []).map((team) => team.name).join(" vs ")} · game ${game.gameNumber}`;
  elements.resultMeta.textContent = `Series ${game.seriesId ?? "unavailable"} · patch ${game.patch ?? "unknown"} · ${game.startedAt ?? "start time unavailable"} · GRID game ${game.gameId ?? "synthetic sample"}`;
  elements.resultOutcome.textContent = game.outcomeVerified
    ? `${game.winner?.name ?? "Winner"} won · verified metadata`
    : "Outcome unverified";
  elements.resultLimits.textContent = `${payload.roleMetadataLimit ?? ""} ${(analysis.limitations ?? []).join(" ")}`;
  renderCoachBriefing(payload);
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
  replayTimeline = timeline;
  replayCards = new Map();
  replayMistakes = mistakeAnalysis?.mistakes ?? [];
  const matchedMistakeCount = renderTimeline();
  elements.timeline.scrollTo({ left: 0, behavior: "instant" });
  if (!matchedMistakeCount && (elements.timeline.children.length || !hiddenEventCount)) {
    elements.playbackStatus.textContent = "No timestamp-matched mistakes in this replay. Playback is available.";
  }
  renderReplayCharts(payload);
  renderMistakeAnalysis(mistakeAnalysis);
  renderWinCauses(mistakeAnalysis);
  setReplayMode(replayMode);
}

function timelineCard(event) {
  const cached = replayCards.get(event);
  if (cached) return cached;
  const card = renderEventCard(event, {
    document,
    itemCatalog,
    normalizeItemName: normalizeName,
    formatTime,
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
        renderItemDetailIcon(item),
        renderItemDescription(item),
        item?.plaintext,
        `Cost · ${item?.gold?.total ?? "not available"}`,
      ], trigger);
    },
  });
  replayCards.set(event, card);
  return card;
}

function renderTimeline() {
  const sourceIndexes = new Map(replayTimeline.map((event, index) => [event, index]));
  const timeline = filterTimelineEvents(replayTimeline, readEventFilters());
  const cards = timeline.map((event) => timelineCard(event));
  const shown = new Set(cards);
  for (const card of Array.from(elements.timeline.children)) {
    if (!shown.has(card)) card.remove();
  }
  for (const [index, card] of cards.entries()) {
    const current = elements.timeline.children[index] ?? null;
    if (current !== card) elements.timeline.insertBefore(card, current);
  }
  for (const [index, event] of timeline.entries()) {
    const card = cards[index];
    card.dataset.timelineIndex = String(sourceIndexes.get(event));
    const timeSec = event.timeSec;
    if (timeSec !== null && timeSec !== undefined && timeSec !== "" && Number.isFinite(Number(timeSec))) {
      card.dataset.timeSec = String(Number(timeSec));
    } else {
      delete card.dataset.timeSec;
    }
  }
  scrubberTimes = buildScrubberTimes(timeline);
  hiddenEventCount = replayTimeline.length - timeline.length;
  elements.filterCount.textContent = hiddenEventCount ? `${hiddenEventCount} hidden` : "";
  elements.timelineEmpty.hidden = timeline.length > 0;
  elements.timelineEmpty.textContent = hiddenEventCount && !timeline.length
    ? `${hiddenEventCount === 1 ? "The only event in this replay is" : `All ${hiddenEventCount} events in this replay are`} hidden by the current filters. Tick a box under Filter Events to show events.`
    : NO_TIMELINE_EVENTS_MESSAGE;
  elements.timelineMarkerTrack.replaceChildren(...timeline.map((event, index) => {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "replay-timeline-marker";
    marker.setAttribute("data-slider-item", "");
    marker.dataset.timelineMarkerIndex = String(index);
    marker.dataset.sequenceNumber = String(event?.sequenceNumber ?? "");
    const label = String(event?.label ?? event?.kind ?? "Observed event").trim();
    marker.textContent = `${formatTime(event?.timeSec)} · ${label}`;
    marker.setAttribute("aria-label", `Jump to ${label} at ${formatTime(event?.timeSec)}`);
    marker.addEventListener("click", () => seekToSequence(event?.sequenceNumber));
    return marker;
  }));
  renderHighlightStrip(timeline);
  enhanceSliders(elements.timelineMarkers);
  syncTimelineMarkers(playback.getState().activeIndex);
  return playback.setMistakes(replayMistakes);
}

function applyEventFilters() {
  const state = playback.getState();
  const activeSourceIndex = elements.timeline.children[state.activeIndex]?.dataset.timelineIndex ?? 0;
  dismissedMistakeIndex = null;
  renderTimeline();
  const sourceIndexes = Array.from(elements.timeline.children, (card) => Number(card.dataset.timelineIndex));
  playback.seekTo(filteredIndexForSource(sourceIndexes, activeSourceIndex));
  if (state.playing) playback.playTimeline();
}

function closeFilterMenuOnOutsidePress(event) {
  if (!elements.filterMenu.contains(event.target)) elements.filterMenu.open = false;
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
  elements.uploadStatus.textContent = `${payload.sourceNote} ${game.timeline.length} events loaded; outcome and empirical rates are unverified.`;
}

async function uploadGridFile() {
  const files = [...(elements.fileUpload.files ?? [])];
  if (!files.length) return;
  hideError(elements.uploadError);
  elements.fileUpload.disabled = true;
  elements.sampleButton.disabled = true;
  elements.uploadStatus.textContent = `Reading and decompressing ${files.length} file${files.length === 1 ? "" : "s"} in this browser…`;
  try {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await loadDetailsCatalogs();
    const decodedFiles = await Promise.all(files.map(async (file) => ({ file, text: await decodeGridFile(file.name, new Uint8Array(await file.arrayBuffer())) })));
    const text = decodedFiles.map(({ text }) => text).join("\n");
    const telemetryRecords = decodedFiles.flatMap(({ file, text: fileText }) => parseRecords(fileText, file.name).records);
    renderTelemetryAnalysis(telemetryRecords);
    const envelopes = parseGridJsonl(text);
    uploadedGridGames = buildGridReplayGames(envelopes);
    if (!uploadedGridGames.length) throw new Error("No game-linked GRID events were found in this file.");
    let maxLineCharacters = 0;
    for (const line of text.split(/\r?\n/)) maxLineCharacters = Math.max(maxLineCharacters, line.length);
    uploadedGridStream = { envelopesRead: envelopes.length, maxLineCharacters };
    elements.uploadGameSelect.replaceChildren(...uploadedGridGames.map((game, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      const telemetry = telemetryGames[index];
      option.textContent = telemetry
        ? gameCatalogLabel(telemetry, index)
        : `Game ${game.gameNumber ?? index + 1} · ${game.timeline.length} events`;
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
elements.coachToggle.addEventListener("click", () => setReplayMode("coach"));
elements.analystToggle.addEventListener("click", () => setReplayMode("analyst"));
elements.highlightsToggle.addEventListener("click", () => setReplayViewMode("highlights"));
elements.fullZstToggle.addEventListener("click", () => setReplayViewMode("full"));
elements.fullZstSideFilter.addEventListener("change", applyEventFilters);
elements.fullZstLaneFilter.addEventListener("change", applyEventFilters);
elements.telemetryDownload.addEventListener("click", downloadTelemetryBriefing);
elements.telemetryGameSelect.addEventListener("change", () => {
  const game = telemetryGames[Number(elements.telemetryGameSelect.value)];
  if (!game) return;
  renderTelemetryGame(game, telemetryGames);
});
elements.playTimeline.addEventListener("click", playTimeline);
elements.pauseTimeline.addEventListener("click", pauseTimeline);
elements.stepBackward.addEventListener("click", stepBackward);
elements.stepForward.addEventListener("click", stepForward);
elements.timelineSpeed.addEventListener("change", () => playback.setSpeed(elements.timelineSpeed.value));
elements.showMistakes.addEventListener("click", () => playback.setMistakesVisible(!playback.getState().mistakesVisible));
elements.briefingDownload.addEventListener("click", downloadTacticalBriefing);
elements.scrubber.addEventListener("input", seekFromScrubber);
elements.scrubber.addEventListener("change", finishScrub);
for (const { key, shown } of EVENT_FILTERS) {
  filterInputs.get(key).checked = shown;
  filterInputs.get(key).addEventListener("change", applyEventFilters);
}
elements.filterMenu.addEventListener("toggle", () => {
  if (elements.filterMenu.open) document.addEventListener("pointerdown", closeFilterMenuOnOutsidePress);
  else document.removeEventListener("pointerdown", closeFilterMenuOnOutsidePress);
});
elements.filterMenu.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !elements.filterMenu.open) return;
  elements.filterMenu.open = false;
  elements.filterMenu.querySelector("summary")?.focus();
});
elements.mistakeOverlayClose.addEventListener("click", () => {
  dismissedMistakeIndex = playback.getState().activeIndex;
  elements.mistakeOverlay.hidden = true;
});
elements.detailDialog.addEventListener("close", () => detailReturnFocus?.focus());
elements.replayValidCount.textContent = "Checking local data…";
setReplayMode("coach");
setReplayViewMode("highlights");
updatePlaybackControls(playback.getState());
loadGridReplayStatus();