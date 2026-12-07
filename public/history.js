import { renderEventCard as buildEventCard } from "./history-timeline.mjs";
import { buildGridReplayGames, buildUploadedReplay, decodeGridFile, parseGridJsonl } from "./history-upload.mjs";

const elements = {
  setup: document.querySelector("#setup-view"),
  play: document.querySelector("#play-view"),
  gameSelect: document.querySelector("#game-select"),
  coachTeam: document.querySelector("#coach-team"),
  hiddenTeam: document.querySelector("#hidden-team"),
  gameCount: document.querySelector("#game-count"),
  startButton: document.querySelector("#start-button"),
  newRunButton: document.querySelector("#new-run-button"),
  setupError: document.querySelector("#setup-error"),
  profileTitle: document.querySelector("#profile-title"),
  profileState: document.querySelector("#profile-state"),
  profileError: document.querySelector("#profile-error"),
  profileContent: document.querySelector("#profile-content"),
  profileCaption: document.querySelector("#profile-caption"),
  profileSeriesCount: document.querySelector("#profile-series-count"),
  profileSampleCount: document.querySelector("#profile-sample-count"),
  profileShrinkage: document.querySelector("#profile-shrinkage"),
  profileSeriesIds: document.querySelector("#profile-series-ids"),
  profilePicks: document.querySelector("#profile-picks"),
  profileBans: document.querySelector("#profile-bans"),
  seriesId: document.querySelector("#series-id"),
  gameNumber: document.querySelector("#game-number"),
  actionList: document.querySelector("#action-list"),
  emptyBoard: document.querySelector("#empty-board"),
  progressLabel: document.querySelector("#progress-label"),
  progressBar: document.querySelector("#progress-bar"),
  turnSlot: document.querySelector("#turn-slot"),
  forecastForm: document.querySelector("#forecast-form"),
  actionType: document.querySelector("#action-type"),
  character: document.querySelector("#character-input"),
  championSearch: document.querySelector("#champion-search"),
  championPicker: document.querySelector("#champion-picker"),
  championPickerEmpty: document.querySelector("#champion-picker-empty"),
  selectedChampion: document.querySelector("#selected-champion"),
  submitButton: document.querySelector("#submit-button"),
  forecastError: document.querySelector("#forecast-error"),
  decisionFormWrap: document.querySelector("#decision-form-wrap"),
  finishedMessage: document.querySelector("#finished-message"),
  revealCard: document.querySelector("#reveal-card"),
  revealSlot: document.querySelector("#reveal-slot"),
  revealType: document.querySelector("#reveal-type"),
  revealCharacter: document.querySelector("#reveal-character"),
  revealSummary: document.querySelector("#reveal-summary"),
  revealPoints: document.querySelector("#reveal-points"),
  typeResult: document.querySelector("#type-result"),
  characterResult: document.querySelector("#character-result"),
  scoreValue: document.querySelector("#score-value"),
  scoreUnit: document.querySelector("#score-unit"),
  scoreProgress: document.querySelector("#score-progress"),
  scoreType: document.querySelector("#score-type"),
  scoreCharacter: document.querySelector("#score-character"),
  scoreTypeBar: document.querySelector("#score-type-bar"),
  scoreCharacterBar: document.querySelector("#score-character-bar"),
  debrief: document.querySelector("#final-debrief"),
  debriefCount: document.querySelector("#debrief-count"),
  debriefRows: document.querySelector("#debrief-rows"),
  debriefEmpty: document.querySelector("#debrief-empty"),
  biggestDivergence: document.querySelector("#biggest-divergence"),
  divergenceSummary: document.querySelector("#divergence-summary"),
  divergenceScore: document.querySelector("#divergence-score"),
  championDrawer: document.querySelector("#champion-drawer"),
  championDetailClose: document.querySelector("#champion-detail-close"),
  championDetailIcon: document.querySelector("#champion-detail-icon"),
  championDetailTitle: document.querySelector("#champion-detail-title"),
  championDetailTitleline: document.querySelector("#champion-detail-titleline"),
  championDetailTags: document.querySelector("#champion-detail-tags"),
  championDetailRoles: document.querySelector("#champion-detail-roles"),
  championDetailArchetypes: document.querySelector("#champion-detail-archetypes"),
  championPickContext: document.querySelector("#champion-pick-context"),
  championBanContext: document.querySelector("#champion-ban-context"),
  championContextNote: document.querySelector("#champion-context-note"),
  championDataDragonLink: document.querySelector("#champion-data-dragon-link"),
  championDetailLoading: document.querySelector("#champion-detail-loading"),
  championDetailError: document.querySelector("#champion-detail-error"),
  championDetailStats: document.querySelector("#champion-detail-stats"),
  championDetailPassive: document.querySelector("#champion-detail-passive"),
  championDetailAbilities: document.querySelector("#champion-detail-abilities"),
  championDetailAvailability: document.querySelector("#champion-detail-availability"),
  championFirstPickContext: document.querySelector("#champion-first-pick-context"),
  championPatchContext: document.querySelector("#champion-patch-context"),
  championRoleDistribution: document.querySelector("#champion-role-distribution"),
  championSynergy: document.querySelector("#champion-synergy"),
  championCounters: document.querySelector("#champion-counters"),
  championAllyTips: document.querySelector("#champion-ally-tips"),
  championEnemyTips: document.querySelector("#champion-enemy-tips"),
  draftStateStatus: document.querySelector("#draft-state-status"),
  draftStateContent: document.querySelector("#draft-state-content"),
  revealIcon: document.querySelector("#reveal-icon"),
  teamItemsVersion: document.querySelector("#team-items-version"),
  teamItemsStatus: document.querySelector("#team-items-status"),
  teamItemsError: document.querySelector("#team-items-error"),
  coachItems: document.querySelector("#coach-items"),
  opponentItems: document.querySelector("#opponent-items"),
  itemDrawer: document.querySelector("#item-drawer"),
  itemDetailClose: document.querySelector("#item-detail-close"),
  itemDetailIcon: document.querySelector("#item-detail-icon"),
  itemDetailTitle: document.querySelector("#item-detail-title"),
  itemDetailGold: document.querySelector("#item-detail-gold"),
  itemDetailTags: document.querySelector("#item-detail-tags"),
  itemDetailStats: document.querySelector("#item-detail-stats"),
  itemDetailDescription: document.querySelector("#item-detail-description"),
  itemDetailReason: document.querySelector("#item-detail-reason"),
  itemDetailCounters: document.querySelector("#item-detail-counters"),
  itemDetailFrom: document.querySelector("#item-detail-from"),
  itemDetailInto: document.querySelector("#item-detail-into"),
  itemDetailExclusion: document.querySelector("#item-detail-exclusion"),
  gridReplayStatus: document.querySelector("#grid-replay-status"),
  gridReplayValidCount: document.querySelector("#grid-replay-valid-count"),
  gridReplayNote: document.querySelector("#grid-replay-note"),
  gridReplayError: document.querySelector("#grid-replay-error"),
  gridGameSelect: document.querySelector("#grid-game-select"),
  gridIncludeInvalid: document.querySelector("#grid-include-invalid"),
  gridLoadGame: document.querySelector("#grid-load-game"),
  gridFileUpload: document.querySelector("#grid-file-upload"),
  gridUploadGameLabel: document.querySelector("#grid-upload-game-label"),
  gridUploadGameSelect: document.querySelector("#grid-upload-game-select"),
  gridUploadStatus: document.querySelector("#grid-upload-status"),
  gridUploadError: document.querySelector("#grid-upload-error"),
  loadSampleButton: document.querySelector("#load-sample-btn"),
  gridGameValidity: document.querySelector("#grid-game-validity"),
  gridReplayResult: document.querySelector("#grid-replay-result"),
  gridResultTitle: document.querySelector("#grid-result-title"),
  gridResultMeta: document.querySelector("#grid-result-meta"),
  gridResultOutcome: document.querySelector("#grid-result-outcome"),
  gridResultLimits: document.querySelector("#grid-result-limits"),
  gridTeamReviews: document.querySelector("#grid-team-reviews"),
  gridStreamStats: document.querySelector("#grid-stream-stats"),
  gridEventTimeline: document.querySelector("#grid-event-timeline"),
  gridTimelineEmpty: document.querySelector("#grid-timeline-empty"),
  mistakeAnalysis: document.querySelector("#mistake-analysis"),
  mistakeContent: document.querySelector("#mistake-content"),
  whatIfContent: document.querySelector("#what-if-content"),
  escortContent: document.querySelector("#escort-content"),
  winCauseContent: document.querySelector("#win-cause-content"),
};

let games = [];
let session = null;
let profileData = null;
let championCatalog = new Map();
let drawerReturnFocus = null;
let itemCatalog = new Map();
let itemCatalogLoaded = false;
let itemCatalogPromise = null;
let itemDrawerReturnFocus = null;
let teamItemsTimer = null;
let gridGames = [];
let lastGridAnalysis = null;
let uploadedGridGames = [];
let uploadedGridStream = null;

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "The request could not be completed.");
  }
  return payload;
}

async function loadItemCatalog() {
  if (itemCatalogLoaded) return;
  if (itemCatalogPromise) return itemCatalogPromise;

  itemCatalogPromise = request("/api/items")
    .then((payload) => {
      itemCatalog = new Map(Object.entries(payload.items ?? {}));
      elements.teamItemsVersion.textContent = `Data Dragon · ${payload.version ?? "unavailable"}`;
      if (!payload.itemCatalogAvailable) {
        elements.teamItemsStatus.textContent = "Item data unavailable.";
      }
    })
    .catch((error) => {
      itemCatalog.clear();
      elements.teamItemsVersion.textContent = "Data Dragon · unavailable";
      elements.teamItemsStatus.textContent = "Item data unavailable.";
      showError(elements.teamItemsError, error.message);
    })
    .finally(() => {
      itemCatalogLoaded = true;
      itemCatalogPromise = null;
    });
  return itemCatalogPromise;
}

async function loadGames() {
  try {
    const data = await request("/api/games");
    games = data.games;
    elements.gameSelect.replaceChildren(...games.map((game) => {
      const option = document.createElement("option");
      option.value = String(game.number);
      option.textContent = `Game ${game.number} · ${game.actionCount} actions`;
      return option;
    }));
    elements.gameSelect.disabled = games.length === 0;
    elements.startButton.disabled = games.length === 0;
    elements.gameCount.textContent = `${data.gameCount} games · 1 series`;
  } catch (error) {
    elements.gameCount.textContent = "Data unavailable";
    showError(elements.setupError, error.message);
  }
}

function renderGridGameSelection() {
  const game = gridGames.find((candidate) => candidate.gameId === elements.gridGameSelect.value);
  elements.gridLoadGame.disabled = !game;
  if (!game) {
    elements.gridGameValidity.textContent = "";
    return;
  }
  elements.gridGameValidity.textContent = game.eligible
    ? "Finished and session_valid=true; outcome metadata is eligible for verified win/loss review."
    : `Unverified: ${game.validityReasons.join("; ")}. Timeline may be inspected, but no verified win/loss analysis will be shown.`;
}

async function loadGridGames() {
  const includeInvalid = elements.gridIncludeInvalid.checked;
  const payload = await request(`/api/grid/games?limit=2000${includeInvalid ? "&includeInvalid=true" : ""}`);
  gridGames = payload.games ?? [];
  elements.gridGameSelect.replaceChildren(...gridGames.map((game) => {
    const option = document.createElement("option");
    option.value = game.gameId;
    const teams = game.teams.map((team) => team.name).join(" vs ");
    const result = game.eligible
      ? `winner ${game.teams.find((team) => team.id === game.winnerTeamId)?.name ?? "unknown"}`
      : "unverified session";
    option.textContent = `${game.startedAt?.slice(0, 10) ?? "date n/a"} · ${teams} · game ${game.gameNumber} · ${result}`;
    return option;
  }));
  elements.gridGameSelect.disabled = gridGames.length === 0;
  elements.gridReplayValidCount.textContent = `${payload.summary.eligibleGameCount} eligible · ${payload.summary.excludedGameCount} excluded`;
  elements.gridReplayStatus.textContent = includeInvalid
    ? `Showing ${gridGames.length} games, including invalid or unfinished sessions; only eligible games receive verified outcome analysis.`
    : `Showing ${gridGames.length} finished, valid games. ${payload.summary.excludedGameCount} invalid or unfinished rows are filtered.`;
  renderGridGameSelection();
}

async function loadGridReplayStatus() {
  try {
    const status = await request("/api/grid/status");
    elements.gridReplayNote.textContent = status.note;
    if (!status.available) {
      elements.gridReplayStatus.textContent = "Local GRID data is not configured.";
      elements.gridReplayValidCount.textContent = "Local dataset unavailable";
      elements.gridGameSelect.disabled = true;
      elements.gridLoadGame.disabled = true;
      return;
    }
    elements.gridReplayStatus.textContent = `Local metadata available: ${status.gameCount} LoL game rows; ${status.eligibleGameCount} eligible for verified outcome review.`;
    await loadGridGames();
  } catch (error) {
    elements.gridReplayStatus.textContent = "Historical GRID replay unavailable.";
    showError(elements.gridReplayError, error.message);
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

function renderEventCard(event) {
  return buildEventCard(event, {
    document,
    itemCatalog,
    normalizeItemName: normalizeChampionName,
    renderChampionIcon,
    openChampionDetails,
    openItemDetails,
  });
}

function renderGridReplay(payload) {
  const { game, analysis, timeline, stream } = payload;
  lastGridAnalysis = analysis.mistakeAnalysis ?? null;
  renderDebrief();
  elements.gridReplayResult.hidden = false;
  elements.gridResultTitle.textContent = `${game.teams.map((team) => team.name).join(" vs ")} · game ${game.gameNumber}`;
  elements.gridResultMeta.textContent = `Series ${game.seriesId} · patch ${game.patch ?? "unknown"} · ${game.startedAt ?? "start time unavailable"} · GRID game ${game.gameId}`;
  elements.gridResultOutcome.textContent = game.outcomeVerified
    ? `${game.winner.name} won · verified metadata`
    : "Outcome unverified";
  elements.gridResultLimits.textContent = `${payload.roleMetadataLimit} ${analysis.limitations.join(" ")}`;
  elements.gridTeamReviews.replaceChildren();
  if (!analysis.byTeam.length) {
    const note = document.createElement("p");
    note.className = "grid-data-boundary";
    note.textContent = `No verified win/loss attribution: ${game.validityReasons.join("; ")}. This session is explicitly excluded from verified outcomes.`;
    elements.gridTeamReviews.append(note);
  }
  for (const team of analysis.byTeam) {
    const card = document.createElement("article");
    card.className = "grid-team-review-card";
    const heading = document.createElement("h4");
    heading.textContent = `${team.teamName} · ${team.outcome.toLocaleUpperCase("en-US")}`;
    card.append(heading);
    appendReviewList(card, "Observed context (not causal proof)", team.observedAdvantages);
    appendReviewList(card, "Improvement opportunities", team.improvementOpportunities);
    appendReviewList(card, "Evidence-based review points & remediation", team.mistakes);
    elements.gridTeamReviews.append(card);
  }
  elements.gridStreamStats.textContent = `${stream.envelopesRead} envelopes · ${stream.relevantEvents} events · ${analysis.situationalGuidance.length} coaching cues · max line ${Math.round(stream.maxLineCharacters / 1024)} KiB`;
  elements.gridEventTimeline.replaceChildren(...timeline.map(renderEventCard));
  elements.gridTimelineEmpty.hidden = timeline.length > 0;
}

async function loadGridReplay() {
  const gameId = elements.gridGameSelect.value;
  if (!gameId) return;
  hideError(elements.gridReplayError);
  elements.gridLoadGame.disabled = true;
  elements.gridReplayStatus.textContent = "Streaming and reconstructing the selected series feed…";
  try {
    const payload = await request(`/api/grid/games/${encodeURIComponent(gameId)}`);
    renderGridReplay(payload);
    elements.gridReplayStatus.textContent = payload.game.outcomeVerified
      ? "Timeline reconstructed. Win/loss observations are verified from finished, session_valid GRID metadata."
      : "Timeline reconstructed for inspection; the GRID session is not eligible for verified win/loss analysis.";
  } catch (error) {
    showError(elements.gridReplayError, error.message);
    elements.gridReplayStatus.textContent = "Could not reconstruct this game.";
  } finally {
    renderGridGameSelection();
  }
}

function renderUploadedGridGame() {
  const index = Number(elements.gridUploadGameSelect.value) || 0;
  const game = uploadedGridGames[index];
  if (!game) return;
  const payload = buildUploadedReplay(game, uploadedGridGames.length, uploadedGridStream);
  renderGridReplay(payload);
  elements.gridUploadStatus.textContent = `${payload.sourceNote} ${game.timeline.length} events shown; outcome and empirical rates are unverified.`;
}

async function uploadGridFile() {
  const [file] = elements.gridFileUpload.files ?? [];
  if (!file) return;
  hideError(elements.gridUploadError);
  elements.gridFileUpload.disabled = true;
  elements.loadSampleButton.disabled = true;
  elements.gridUploadStatus.textContent = `Reading and decompressing ${file.name} in this browser…`;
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
    elements.gridUploadGameSelect.replaceChildren(...uploadedGridGames.map((game, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `Game ${game.gameNumber ?? index + 1} · ${game.timeline.length} events`;
      return option;
    }));
    elements.gridUploadGameLabel.hidden = uploadedGridGames.length < 2;
    elements.gridUploadGameSelect.value = "0";
    renderUploadedGridGame();
  } catch (error) {
    uploadedGridGames = [];
    uploadedGridStream = null;
    elements.gridUploadGameLabel.hidden = true;
    elements.gridUploadStatus.textContent = "Could not load this GRID file.";
    showError(elements.gridUploadError, error.message || "Invalid file format.");
  } finally {
    elements.gridFileUpload.disabled = false;
    elements.loadSampleButton.disabled = false;
  }
}

async function loadSampleReplay() {
  hideError(elements.gridUploadError);
  elements.gridFileUpload.disabled = true;
  elements.loadSampleButton.disabled = true;
  elements.gridUploadStatus.textContent = "Loading the synthetic sample replay…";
  try {
    const payload = await request("/sample-replay.json");
    if (!payload.game || !Array.isArray(payload.timeline) || !payload.analysis || !payload.stream) {
      throw new Error("The sample replay has an invalid format.");
    }
    uploadedGridGames = [];
    uploadedGridStream = null;
    elements.gridUploadGameLabel.hidden = true;
    renderGridReplay(payload);
    elements.gridUploadStatus.textContent = "Loaded synthetic sample replay. The 20 events are illustrative only; no match outcome or empirical rate is represented.";
  } catch (error) {
    elements.gridUploadStatus.textContent = "Could not load the sample replay.";
    showError(elements.gridUploadError, error.message || "Sample data is unavailable.");
  } finally {
    elements.gridFileUpload.disabled = false;
    elements.loadSampleButton.disabled = false;
  }
}

async function loadProfile() {
  try {
    const data = await request("/api/profile");
    renderProfile(data);
  } catch (error) {
    elements.profileState.textContent = "Profile unavailable";
    elements.profileError.textContent = error.message;
    elements.profileError.hidden = false;
  }
}

async function loadChampions() {
  try {
    const data = await request("/api/champions");
    championCatalog = new Map();
    for (const champion of Object.values(data.champions)) {
      championCatalog.set(normalizeChampionName(champion.displayName), champion);
      championCatalog.set(normalizeChampionName(champion.ddragonKey), champion);
    }
    if (profileData) {
      renderRoleSummary(elements.profilePicks, profileData.summary.picksByRole, "picks");
      renderRoleSummary(elements.profileBans, profileData.summary.bansByRole, "bans");
    }
    renderChampionPicker();
  } catch {
    championCatalog = new Map();
    renderChampionPicker();
  }
}

function renderProfile(data) {
  profileData = data;
  const { profile, summary } = data;
  elements.profileTitle.textContent = profile.teamName;
  elements.profileState.textContent = `${summary.seriesCount} prior series`;
  elements.profileCaption.textContent = "Role-tagged picks and bans observed in Karmine Corp's prior drafts.";
  elements.profileSeriesCount.textContent = String(summary.seriesCount);
  elements.profileSampleCount.textContent = String(summary.sampleCount);
  elements.profileShrinkage.textContent = summary.averageComfortShrinkage === null
    ? "Unavailable"
    : `${Math.round(summary.averageComfortShrinkage * 100)}%`;
  elements.profileSeriesIds.replaceChildren(...profile.seriesIds.map((seriesId) => {
    const item = document.createElement("li");
    item.textContent = seriesId;
    return item;
  }));
  renderRoleSummary(elements.profilePicks, summary.picksByRole, "picks");
  renderRoleSummary(elements.profileBans, summary.bansByRole, "bans");
  renderMatchup();
  elements.profileContent.hidden = false;
  elements.profileError.hidden = true;
}

function renderMatchup(currentSession = session) {
  const coachTeamIndex = currentSession?.teams?.indexOf(currentSession.coachTeamId) ?? -1;
  elements.coachTeam.textContent = coachTeamIndex >= 0
    ? `Side ${String.fromCharCode(65 + coachTeamIndex)}`
    : "—";
  elements.hiddenTeam.textContent = profileData?.profile?.teamName ?? "—";
}

function renderRoleSummary(container, byRole, actionName) {
  container.replaceChildren(...Object.entries(byRole).map(([role, champions]) => {
    const card = document.createElement("article");
    card.className = "profile-role-card";
    card.dataset.role = role.toLocaleLowerCase("en-US");

    const heading = document.createElement("h4");
    heading.textContent = role;
    card.append(heading);

    if (!champions.length) {
      const empty = document.createElement("p");
      empty.className = "profile-empty";
      empty.textContent = `No role-tagged ${actionName} samples.`;
      card.append(empty);
      return card;
    }

    const list = document.createElement("div");
    list.className = "profile-champion-list";
    for (const champion of champions) {
      const info = getChampionInfo(champion.character);
      const count = actionName === "picks"
        ? info?.profilePickCount ?? champion.samples
        : info?.profileBanCount ?? champion.samples;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "champion-chip";
      button.title = `${info?.displayName ?? champion.character} — roles: ${(info?.roles ?? [role]).join(", ") || "not available"} — archetypes: ${(info?.archetypes ?? []).join(", ") || "not available"}`;
      button.setAttribute("aria-label", `${info?.displayName ?? champion.character}, ${count} ${actionName}, ${role}`);
      button.append(renderChampionIcon(champion.character, "champion-chip-icon"));

      const name = document.createElement("span");
      name.className = "champion-chip-name";
      name.textContent = info?.displayName ?? champion.character;
      const badge = document.createElement("span");
      badge.className = "champion-chip-count";
      badge.textContent = String(count);
      button.append(name, badge);
      button.addEventListener("click", () => openChampionDetails(champion.character, button));
      list.append(button);
    }
    card.append(list);
    return card;
  }));
}

function normalizeChampionName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function getChampionInfo(name) {
  return championCatalog.get(normalizeChampionName(name)) ?? null;
}

function renderChampionIcon(name, className) {
  const info = getChampionInfo(name);
  if (!info?.squareIconUrl) return makeChampionPlaceholder(name, className);

  const image = document.createElement("img");
  image.className = className;
  image.src = info.squareIconUrl;
  image.alt = "";
  image.title = info.displayName;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.replaceWith(makeChampionPlaceholder(name, className)), { once: true });
  return image;
}

function makeChampionPlaceholder(name, className) {
  const placeholder = document.createElement("span");
  placeholder.className = `${className} champion-icon-placeholder`;
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.textContent = String(name || "?").trim().charAt(0).toLocaleUpperCase("en-US") || "?";
  return placeholder;
}

async function openChampionDetails(name, trigger) {
  const info = getChampionInfo(name) ?? {};
  drawerReturnFocus = trigger;
  elements.championDetailIcon.replaceChildren(renderChampionIcon(name, "champion-detail-image"));
  elements.championDetailTitle.textContent = info.displayName ?? name;
  elements.championDetailTitleline.textContent = "";
  elements.championDetailTags.textContent = `Data Dragon tags · ${(info.tags ?? []).join(", ") || "loading"}`;
  elements.championDetailRoles.textContent = `Roles · ${(info.roles ?? []).join(", ") || "not available"}`;
  elements.championDetailArchetypes.textContent = `Archetypes · ${(info.archetypes ?? []).join(", ") || "not available"}`;
  const hasProfileCounts = Number.isFinite(info.profilePickCount) && Number.isFinite(info.profileBanCount);
  elements.championPickContext.textContent = hasProfileCounts
    ? `Picked ${info.profilePickCount} times across ${info.profilePickSeriesCount} profile series.`
    : "Profile pick count is unavailable.";
  elements.championBanContext.textContent = hasProfileCounts
    ? `Banned ${info.profileBanCount} times across ${info.profileBanSeriesCount} profile series.`
    : "Profile ban count is unavailable.";
  const notes = [];
  if (hasProfileCounts && info.profileBanCount >= 2) notes.push("Frequent ban target in these profile samples.");
  if (hasProfileCounts && info.profilePickCount >= 3) notes.push("Repeatedly picked in these profile samples.");
  elements.championContextNote.textContent = notes.join(" ");
  elements.championContextNote.hidden = notes.length === 0;
  if (info.squareIconUrl) {
    elements.championDataDragonLink.href = info.squareIconUrl;
    elements.championDataDragonLink.hidden = false;
  } else {
    elements.championDataDragonLink.removeAttribute("href");
    elements.championDataDragonLink.hidden = true;
  }
  elements.championDetailLoading.textContent = "Loading champion details…";
  elements.championDetailLoading.hidden = false;
  elements.championDetailError.hidden = true;
  elements.championDetailStats.replaceChildren();
  elements.championDetailPassive.replaceChildren();
  elements.championDetailAbilities.replaceChildren();
  elements.championFirstPickContext.textContent = "";
  elements.championPatchContext.textContent = "";
  elements.championRoleDistribution.replaceChildren();
  elements.championSynergy.replaceChildren();
  elements.championCounters.replaceChildren();
  elements.championAllyTips.replaceChildren();
  elements.championEnemyTips.replaceChildren();
  elements.championDrawer.hidden = false;
  elements.championDetailClose.focus();

  try {
    const data = await request(`/api/champions/${encodeURIComponent(info.displayName ?? name)}`);
    const champion = Object.values(data.champions ?? {})[0];
    if (!champion) throw new Error("Champion detail is unavailable.");
    renderChampionDetails(champion, name);
  } catch (error) {
    elements.championDetailLoading.hidden = true;
    elements.championDetailError.textContent = `${error.message} Summary profile data remains available.`;
    elements.championDetailError.hidden = false;
  }
}

function renderChampionDetails(champion, requestedName) {
  const profile = champion.profile ?? {};
  elements.championDetailLoading.hidden = true;
  elements.championDetailTitle.textContent = champion.displayName ?? requestedName;
  elements.championDetailTitleline.textContent = champion.title ?? "";
  elements.championDetailTags.textContent = `Data Dragon tags · ${(champion.tags ?? []).join(", ") || "not available"}`;
  elements.championDetailRoles.textContent = `Roles · ${(champion.roles ?? []).join(", ") || "not available"}`;
  elements.championDetailArchetypes.textContent = `Archetypes · ${(champion.archetypes ?? []).join(", ") || "not available"}`;
  elements.championDetailIcon.replaceChildren(renderChampionIcon(champion.displayName ?? requestedName, "champion-detail-image"));

  const statLabels = {
    hp: "HP", hpperlevel: "HP / level", mp: "Mana", mpperlevel: "Mana / level",
    attackdamage: "Attack damage", attackdamageperlevel: "Attack / level", attackspeed: "Attack speed",
    attackspeedperlevel: "Attack speed / level", armor: "Armor", armorperlevel: "Armor / level",
    spellblock: "Magic resist", spellblockperlevel: "MR / level", movespeed: "Move speed",
    attackrange: "Attack range", hpregen: "HP regen", hpregenperlevel: "HP regen / level",
    mpregen: "Mana regen", mpregenperlevel: "Mana regen / level", crit: "Critical strike",
    critperlevel: "Critical strike / level", difficulty: "Difficulty",
  };
  elements.championDetailStats.replaceChildren(...Object.entries(champion.stats ?? {})
    .filter(([, value]) => Number.isFinite(Number(value)))
    .map(([key, value]) => {
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = statLabels[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2");
      const description = document.createElement("dd");
      description.textContent = String(value);
      wrapper.append(term, description);
      return wrapper;
    }));

  elements.championDetailPassive.replaceChildren();
  if (champion.passive) {
    if (champion.passive.iconUrl) {
      const icon = document.createElement("img");
      icon.src = champion.passive.iconUrl;
      icon.alt = "";
      icon.loading = "lazy";
      elements.championDetailPassive.append(icon);
    }
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = champion.passive.name ?? "Passive";
    const description = document.createElement("p");
    description.textContent = stripMarkup(champion.passive.description);
    content.append(title, description);
    elements.championDetailPassive.append(content);
  } else {
    elements.championDetailPassive.textContent = "Passive details are unavailable.";
  }

  elements.championDetailAbilities.replaceChildren(...(champion.abilities ?? []).map((ability) => {
    const row = document.createElement("article");
    row.className = "champion-ability-row";
    if (ability.iconUrl) {
      const icon = document.createElement("img");
      icon.src = ability.iconUrl;
      icon.alt = "";
      icon.loading = "lazy";
      row.append(icon);
    }
    const content = document.createElement("div");
    const heading = document.createElement("h4");
    heading.textContent = `${ability.key ?? ""} · ${ability.name ?? "Ability"}`;
    const description = document.createElement("p");
    description.textContent = stripMarkup(ability.description);
    const meta = document.createElement("span");
    meta.textContent = `Cooldown ${ability.cooldown ?? "—"} · Cost ${ability.cost ?? "—"}`;
    content.append(heading, description, meta);
    row.append(content);
    return row;
  }));

  const seriesCount = Number(champion.profileSeriesCount ?? profile.seriesCount ?? 0);
  elements.championPickContext.textContent = `Picked ${champion.profilePickCount ?? profile.pickCount ?? 0} times across ${champion.profilePickSeriesCount ?? seriesCount} profile series.`;
  elements.championBanContext.textContent = `Banned ${champion.profileBanCount ?? profile.banCount ?? 0} times across ${champion.profileBanSeriesCount ?? seriesCount} profile series.`;
  elements.championFirstPickContext.textContent = profile.firstPickRate === null || profile.firstPickRate === undefined
    ? "First-pick rate is not available from this profile fixture."
    : `First-pick rate · ${Math.round(profile.firstPickRate * 100)}% (${profile.firstPickCount} of ${profile.firstPickGames} profile games).`;
  const patchEntries = Object.entries(profile.patchDistribution ?? {});
  elements.championPatchContext.textContent = patchEntries.length
    ? `Profile pick patches · ${patchEntries.map(([patch, count]) => `${patch} (${count})`).join(", ")}`
    : "Patch context is not available from this profile fixture.";
  elements.championRoleDistribution.replaceChildren(...Object.entries(profile.roleDistribution ?? {}).map(([role, count]) => {
    const item = document.createElement("span");
    item.textContent = `${role} ${count}`;
    return item;
  }));

  renderMatchupPairs(elements.championSynergy, profile.topSynergyPartners, "togetherCount", "Not enough profile co-pick data.");
  renderMatchupPairs(elements.championCounters, profile.topCounterPicks, "againstCount", "Not enough profile matchup data.");
  renderTipList(elements.championAllyTips, champion.allyTips);
  renderTipList(elements.championEnemyTips, champion.enemyTips);
  const available = getDraftAvailability(champion.displayName ?? requestedName);
  elements.championDetailAvailability.textContent = available === null
    ? "Availability · no active draft"
    : available ? "Available in current draft" : "Unavailable · banned or picked in this game / prior Fearless game";
  elements.championDetailAvailability.dataset.available = String(available);
  if (champion.squareIconUrl) {
    elements.championDataDragonLink.href = champion.squareIconUrl;
    elements.championDataDragonLink.hidden = false;
  }
}

function stripMarkup(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function renderMatchupPairs(container, pairs, countKey, emptyMessage) {
  container.replaceChildren();
  if (!pairs?.length) {
    const empty = document.createElement("p");
    empty.className = "profile-empty";
    empty.textContent = emptyMessage;
    container.append(empty);
    return;
  }
  for (const pair of pairs) {
    const row = document.createElement("div");
    row.className = "champion-matchup-row";
    row.append(renderChampionIcon(pair.champion, "matchup-champion-icon"));
    const name = document.createElement("strong");
    name.textContent = pair.champion;
    const count = document.createElement("span");
    count.textContent = countKey === "againstCount"
      ? `${pair.againstCount} wins from ${pair.meetingCount} meetings · ${Math.round(pair.winRate * 100)}% observed win rate`
      : `${pair.togetherCount} games together · ${pair.winRate === null ? "win rate unavailable" : `${Math.round(pair.winRate * 100)}% team win rate`}`;
    row.append(name, count);
    container.append(row);
  }
}

function renderTipList(container, tips) {
  container.replaceChildren(...(tips ?? []).map((tip) => {
    const item = document.createElement("li");
    item.textContent = stripMarkup(tip);
    return item;
  }));
  if (!tips?.length) {
    const item = document.createElement("li");
    item.textContent = "Tips are not available in the catalog response.";
    container.append(item);
  }
}

function getDraftAvailability(name) {
  if (!session?.draftState?.isAvailable) return null;
  const key = normalizeChampionName(name);
  const entry = Object.entries(session.draftState.isAvailable)
    .find(([champion]) => normalizeChampionName(champion) === key);
  return entry ? entry[1] : true;
}

function renderChampionPicker() {
  const query = normalizeChampionName(elements.championSearch.value);
  const champions = [...new Set(championCatalog.values())]
    .filter((champion) => normalizeChampionName(champion.displayName).includes(query)
      || (champion.roles ?? []).some((role) => normalizeChampionName(role).includes(query)))
    .sort((left, right) => left.displayName.localeCompare(right.displayName, "en-US"));
  const selected = elements.character.value;
  elements.championPicker.replaceChildren(...champions.map((champion) => {
    const available = getDraftAvailability(champion.displayName);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `champion-picker-option${available === false ? " is-unavailable" : ""}`;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(normalizeChampionName(selected) === normalizeChampionName(champion.displayName)));
    button.setAttribute("aria-label", `${champion.displayName}, ${(champion.roles ?? []).join(", ") || "role unavailable"}${available === false ? ", unavailable" : ", available"}`);
    button.title = `${champion.displayName} · ${(champion.roles ?? []).join(", ") || "role unavailable"} · ${available === false ? "unavailable" : "available"}`;
    button.disabled = available === false;
    button.append(renderChampionIcon(champion.displayName, "champion-picker-icon"));
    const name = document.createElement("span");
    name.className = "champion-picker-label";
    name.textContent = champion.displayName;
    const preview = document.createElement("span");
    preview.className = "champion-picker-preview";
    preview.append(renderChampionIcon(champion.displayName, "champion-preview-icon"));
    const previewDetails = document.createElement("span");
    const previewName = document.createElement("strong");
    previewName.textContent = champion.displayName;
    const previewRoles = document.createElement("span");
    previewRoles.textContent = `Roles · ${(champion.roles ?? []).join(", ") || "not available"}`;
    const previewAvailability = document.createElement("span");
    previewAvailability.textContent = available === false ? "Unavailable" : "Available";
    previewDetails.append(previewName, previewRoles, previewAvailability);
    preview.append(previewDetails);
    button.append(name, preview);
    button.addEventListener("click", () => {
      elements.character.value = champion.displayName;
      elements.championSearch.value = "";
      renderChampionPicker();
      elements.championSearch.focus();
    });
    return button;
  }));
  elements.championPickerEmpty.hidden = champions.length > 0;
  elements.championPickerEmpty.textContent = championCatalog.size
    ? "No champions match this search."
    : "Champion catalog unavailable; text search is unavailable.";

  elements.selectedChampion.hidden = !selected;
  elements.selectedChampion.replaceChildren();
  if (selected) {
    elements.selectedChampion.append(renderChampionIcon(selected, "selected-champion-icon"));
    const name = document.createElement("span");
    name.textContent = selected;
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "button button-quiet selected-champion-clear";
    clear.textContent = "×";
    clear.setAttribute("aria-label", `Clear ${selected} selection`);
    clear.addEventListener("click", () => {
      elements.character.value = "";
      renderChampionPicker();
      elements.championSearch.focus();
    });
    elements.selectedChampion.append(name, clear);
  }
}

function renderDraftState(state = session?.draftState) {
  if (!state) {
    elements.draftStateStatus.textContent = "Start a run to track the visible draft.";
    elements.draftStateContent.replaceChildren();
    return;
  }
  elements.draftStateStatus.textContent = "Only revealed actions count; flex picks stay unassigned without lane data.";
  elements.draftStateContent.replaceChildren(...["blue", "red"].map((side) => {
    const card = document.createElement("section");
    card.className = `draft-state-side draft-state-${side}`;
    const heading = document.createElement("h4");
    heading.textContent = `${side.toLocaleUpperCase("en-US")} SIDE`;
    const counts = document.createElement("p");
    counts.className = "draft-state-counts";
    counts.textContent = `${state.remainingPicks[side]} picks · ${state.remainingBans[side]} bans remaining`;
    const roles = document.createElement("div");
    roles.className = "draft-role-list";
    for (const [role, filled] of Object.entries(state.roleFilled[side])) {
      const badge = document.createElement("span");
      badge.className = `draft-role-badge${filled ? " is-filled" : ""}`;
      badge.textContent = role;
      badge.title = filled ? `${role} role represented` : `${role} role not represented yet`;
      roles.append(badge);
    }
    const composition = document.createElement("p");
    composition.className = "draft-composition";
    const values = state.composition[side];
    composition.textContent = `AP ${Math.round(values.apRatio * 100)}% · AD ${Math.round(values.adRatio * 100)}% · ${values.frontlineCount} frontline · ${values.engageCount} engage`;
    card.append(heading, counts, roles, composition);
    return card;
  }));
}

function renderTeamItemsRows(container, team) {
  container.replaceChildren(...team.roles.map((recommendation) => {
    const row = document.createElement("article");
    row.className = `team-item-role-row${recommendation.champion ? " is-ready" : " is-awaiting"}`;
    row.dataset.role = recommendation.role.toLocaleLowerCase("en-US");

    const roleLabel = document.createElement("span");
    roleLabel.className = "team-item-role-label";
    roleLabel.textContent = recommendation.role;
    row.append(roleLabel);

    if (!recommendation.champion) {
      const awaiting = document.createElement("span");
      awaiting.className = "awaiting team-item-awaiting";
      awaiting.textContent = "Awaiting pick";
      row.append(awaiting);
      return row;
    }

    const champion = document.createElement("button");
    champion.type = "button";
    champion.className = "team-item-champion";
    champion.title = `View ${recommendation.champion} champion details`;
    champion.append(renderChampionIcon(recommendation.champion, "team-item-champion-icon"));
    const championName = document.createElement("span");
    championName.textContent = recommendation.champion;
    champion.append(championName);
    champion.addEventListener("click", () => openChampionDetails(recommendation.champion, champion));
    row.append(champion);

    const groups = document.createElement("div");
    groups.className = "team-item-groups";
    for (const [label, items, key] of [
      ["Core", recommendation.coreItems, "core"],
      ["Counter", recommendation.counterItems, "counter"],
      ["Team", recommendation.teamSynergyItems, "synergy"],
    ]) {
      const group = document.createElement("div");
      group.className = `team-item-group team-item-group-${key}`;
      const groupLabel = document.createElement("span");
      groupLabel.className = "team-item-group-label";
      groupLabel.textContent = label;
      group.append(groupLabel);

      if (items?.length) {
        const icons = document.createElement("div");
        icons.className = "team-item-icons";
        for (const item of items) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "item-icon-button";
          button.setAttribute("aria-label", `View ${item.name}: ${item.reasonDetails}`);
          button.title = `${item.name} — ${item.reasonDetails}`;
          const image = document.createElement("img");
          image.className = "item-icon";
          image.src = item.iconUrl;
          image.alt = "";
          image.width = 32;
          image.height = 32;
          image.addEventListener("error", () => {
            const fallback = document.createElement("span");
            fallback.className = "item-icon-fallback";
            fallback.textContent = item.name.slice(0, 1);
            image.replaceWith(fallback);
          }, { once: true });
          button.append(image);
          button.addEventListener("click", () => openItemDetails(item.id, item, recommendation, button));
          icons.append(button);
        }
        group.append(icons);
      } else {
        const empty = document.createElement("span");
        empty.className = key === "core" && itemCatalogLoaded && !itemCatalog.size
          ? "team-item-empty is-warning"
          : "team-item-empty";
        empty.textContent = key === "core"
          ? itemCatalog.size
            ? "No compatible core items; curate this champion in champion-roles.json."
            : "Item data unavailable."
          : "None from current visible context.";
        group.append(empty);
      }
      groups.append(group);
    }
    row.append(groups);

    if (recommendation.notes?.length) {
      const notes = document.createElement("details");
      notes.className = "team-item-notes";
      const summary = document.createElement("summary");
      summary.textContent = "Why these suggestions?";
      const list = document.createElement("ul");
      for (const note of recommendation.notes) {
        const item = document.createElement("li");
        item.textContent = note;
        list.append(item);
      }
      notes.append(summary, list);
      row.append(notes);
    }
    return row;
  }));
}

function renderTeamItems(data) {
  elements.coachItems.previousElementSibling.textContent = `Our team (${data.coach.teamName})`;
  elements.opponentItems.previousElementSibling.textContent = `Opponent (${data.opponent.teamName} · revealed picks)`;
  renderTeamItemsRows(elements.coachItems, data.coach);
  renderTeamItemsRows(elements.opponentItems, data.opponent);
  if (!data.itemCatalogAvailable) {
    elements.teamItemsStatus.textContent = "Item data unavailable.";
  } else if (!data.teamItemsReady) {
    elements.teamItemsStatus.textContent = "Draft has not started yet.";
  } else {
    elements.teamItemsStatus.textContent = "Recommendations use only picks revealed at this point in the draft.";
  }
}

async function refreshTeamItems(sessionId) {
  await loadItemCatalog();
  if (!session || session.sessionId !== sessionId) return;
  try {
    const data = await request(`/api/team-items?sessionId=${encodeURIComponent(sessionId)}`);
    if (!session || session.sessionId !== sessionId) return;
    hideError(elements.teamItemsError);
    renderTeamItems(data);
  } catch (error) {
    showError(elements.teamItemsError, error.message);
    elements.teamItemsStatus.textContent = "Item recommendations could not be loaded.";
  }
}

function scheduleTeamItemsRefresh() {
  if (!session) return;
  clearTimeout(teamItemsTimer);
  const sessionId = session.sessionId;
  elements.teamItemsStatus.textContent = "Updating recommendations from the visible draft…";
  teamItemsTimer = setTimeout(() => refreshTeamItems(sessionId), 300);
}

function renderItemStats(stats) {
  const definitions = [
    ["FlatPhysicalDamageMod", "Attack damage"],
    ["FlatMagicDamageMod", "Ability power"],
    ["FlatArmor", "Armor"],
    ["FlatSpellBlock", "Magic resistance"],
    ["FlatHPPoolMod", "Health"],
    ["PercentAttackSpeedMod", "Attack speed", true],
    ["AbilityHaste", "Ability haste"],
    ["FlatCritChanceMod", "Critical strike", true],
    ["FlatMovementSpeedMod", "Movement speed"],
  ];
  elements.itemDetailStats.replaceChildren();
  for (const [key, label, percentage] of definitions) {
    const value = Number(stats?.[key] ?? 0);
    if (!value) continue;
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = percentage ? `${Math.round(value * 100)}%` : String(value);
    wrapper.append(term, detail);
    elements.itemDetailStats.append(wrapper);
  }
  if (!elements.itemDetailStats.childElementCount) {
    const empty = document.createElement("p");
    empty.className = "item-detail-meta";
    empty.textContent = "No combat stats listed.";
    elements.itemDetailStats.append(empty);
  }
}

function sanitizeItemDescription(description) {
  const template = document.createElement("template");
  template.innerHTML = String(description ?? "");
  const allowed = new Set(["BR", "B", "STRONG", "EM", "I", "UL", "OL", "LI", "P", "SPAN"]);
  for (const element of [...template.content.querySelectorAll("*")]) {
    if (!allowed.has(element.tagName)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    for (const attribute of [...element.attributes]) element.removeAttribute(attribute.name);
  }
  return template.content;
}

function renderBuildPath(container, ids, recommendationContext) {
  container.replaceChildren();
  if (!ids?.length) {
    const empty = document.createElement("span");
    empty.className = "item-detail-meta";
    empty.textContent = "No path listed.";
    container.append(empty);
    return;
  }
  for (const id of ids) {
    const item = itemCatalog.get(String(id));
    const button = document.createElement("button");
    button.type = "button";
    button.className = "item-build-button";
    button.title = item?.name ?? `Item ${id}`;
    if (item?.iconUrl) {
      const image = document.createElement("img");
      image.src = item.iconUrl;
      image.alt = "";
      image.width = 28;
      image.height = 28;
      button.append(image);
    }
    const label = document.createElement("span");
    label.textContent = item?.name ?? `Item ${id}`;
    button.append(label);
    button.addEventListener("click", () => openItemDetails(id, null, recommendationContext, button));
    container.append(button);
  }
}

function openItemDetails(itemId, recommendation, context, trigger) {
  const item = itemCatalog.get(String(itemId));
  if (!item) {
    showError(elements.teamItemsError, "Item details are unavailable because the catalog entry could not be loaded.");
    return;
  }
  itemDrawerReturnFocus = trigger;
  elements.itemDetailTitle.textContent = item.name;
  elements.itemDetailIcon.src = item.iconUrl;
  elements.itemDetailIcon.alt = "";
  elements.itemDetailGold.textContent = `${item.gold.total.toLocaleString("en-US")} gold · ${item.category}`;
  elements.itemDetailTags.textContent = item.tags.length ? item.tags.join(" · ") : "No tags listed.";
  renderItemStats(item.stats);
  elements.itemDetailDescription.replaceChildren(sanitizeItemDescription(item.description));
  elements.itemDetailReason.textContent = recommendation?.reasonDetails
    ?? recommendation?.reason
    ?? "Build-path item detail.";
  elements.itemDetailCounters.textContent = recommendation?.counters
    ? `Threat tags: ${recommendation.counters}`
    : "";
  renderBuildPath(elements.itemDetailFrom, item.from, context);
  renderBuildPath(elements.itemDetailInto, item.into, context);
  const excludedIds = recommendation ? context?.excludedByGroup ?? [] : [];
  elements.itemDetailExclusion.hidden = !excludedIds.length;
  elements.itemDetailExclusion.textContent = excludedIds.length
    ? `Not shown because this recommendation already includes ${item.name}: ${excludedIds.map((id) => itemCatalog.get(id)?.name ?? id).join(", ")} share an exclusive group.`
    : "";
  elements.itemDrawer.hidden = false;
  elements.itemDetailClose.focus();
}

function closeItemDetails() {
  if (elements.itemDrawer.hidden) return;
  elements.itemDrawer.hidden = true;
  itemDrawerReturnFocus?.focus();
}

function handleItemDrawerKeydown(event) {
  if (elements.itemDrawer.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeItemDetails();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...elements.itemDrawer.querySelectorAll("button:not(:disabled)")]
    .filter((element) => !element.hidden);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function closeChampionDetails() {
  if (elements.championDrawer.hidden) return;
  elements.championDrawer.hidden = true;
  drawerReturnFocus?.focus();
}

function handleDrawerKeydown(event) {
  if (elements.championDrawer.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeChampionDetails();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...elements.championDrawer.querySelectorAll("button:not(:disabled), a[href], summary")]
    .filter((element) => !element.hidden);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

async function startRun() {
  elements.startButton.disabled = true;
  hideError(elements.setupError);
  try {
    session = await request("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        gameNumber: Number(elements.gameSelect.value),
      }),
    });
    renderMatchup(session);
    elements.setup.hidden = true;
    elements.play.hidden = false;
    elements.seriesId.textContent = session.seriesId;
    elements.gameNumber.textContent = String(session.gameNumber).padStart(2, "0");
    elements.forecastForm.reset();
    renderSession();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    showError(elements.setupError, error.message);
    elements.startButton.disabled = false;
  }
}

async function submitForecast(event) {
  event.preventDefault();
  if (!session) return;
  if (!elements.character.value) {
    showError(elements.forecastError, "Select an available champion before locking in your forecast.");
    return;
  }

  elements.submitButton.disabled = true;
  hideError(elements.forecastError);
  try {
    session = await request("/api/forecast", {
      method: "POST",
      body: JSON.stringify({
        sessionId: session.sessionId,
        type: elements.actionType.value,
        character: elements.character.value,
      }),
    });
    elements.forecastForm.reset();
    renderSession();
  } catch (error) {
    showError(elements.forecastError, error.message);
  } finally {
    elements.submitButton.disabled = false;
  }
}

function renderSession() {
  renderEvents();
  renderProgress();
  renderScore();
  renderReveal();
  renderDebrief();
  renderDraftState();
  renderChampionPicker();

  elements.decisionFormWrap.hidden = session.finished;
  elements.finishedMessage.hidden = !session.finished;
  if (session.turn) {
    elements.turnSlot.textContent = String(session.turn.slot).padStart(2, "0");
  }
  scheduleTeamItemsRefresh();
}

function renderDebrief() {
  renderMistakeAnalysis(lastGridAnalysis);
  renderWinCauses(lastGridAnalysis);
  const attempts = session?.attempts ?? [];
  const biggestDivergence = attempts.reduce((lowest, attempt) => (
    !lowest || attempt.detailed.total < lowest.detailed.total ? attempt : lowest
  ), null);
  elements.debrief.hidden = !session?.finished;
  elements.debriefCount.textContent = `${attempts.length} forecasts`;
  elements.biggestDivergence.hidden = !biggestDivergence;
  if (biggestDivergence) {
    elements.divergenceSummary.textContent = `Slot ${String(biggestDivergence.slot).padStart(2, "0")} · ${biggestDivergence.forecast.type} ${biggestDivergence.forecast.character} → ${biggestDivergence.actual.type} ${biggestDivergence.actual.character}`;
    elements.divergenceScore.textContent = `${biggestDivergence.detailed.total.toFixed(2)}%`;
  }
  elements.debriefRows.replaceChildren(...attempts.map((attempt) => {
    const row = document.createElement("tr");
    if (attempt === biggestDivergence) row.className = "is-biggest-divergence";
    const detailed = attempt.detailed;
    const values = [
      String(attempt.slot).padStart(2, "0"),
      `${attempt.forecast.type} ${attempt.forecast.character} → ${attempt.actual.type} ${attempt.actual.character}`,
      formatComponent(detailed.components.action),
      formatComponent(detailed.components.role),
      formatComponent(detailed.components.archetype),
      formatComponent(detailed.components.slot),
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    const mixCell = document.createElement("td");
    mixCell.append(renderComponentStack(detailed));
    row.append(mixCell);
    for (const value of [
      `${detailed.total.toFixed(2)}%`,
      `${Math.round(detailed.coverage * 100)}%`,
      detailed.missing.length ? detailed.missing.join(", ") : "None",
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  }));
  elements.debriefEmpty.hidden = attempts.length > 0;
}

function renderComponentStack(detailed) {
  const weights = { action: 25, role: 25, archetype: 35, slot: 15 };
  const stack = document.createElement("div");
  stack.className = "component-weight-stack";
  stack.setAttribute("role", "img");
  stack.setAttribute("aria-label", Object.entries(weights).map(([name, weight]) => {
    const value = detailed.components[name];
    return `${name}: ${value === null ? "missing" : `${Math.round(value * 100)} percent agreement`} at ${weight} percent weight`;
  }).join("; "));

  for (const [name, weight] of Object.entries(weights)) {
    const value = detailed.components[name];
    const segment = document.createElement("span");
    segment.className = `component-weight-segment component-${name}${value === null ? " is-missing" : ""}`;
    segment.style.flexBasis = `${weight}%`;
    segment.title = `${name}: ${weight}% weight · ${value === null ? "missing" : `${Math.round(value * 100)}% agreement`}`;
    const fill = document.createElement("span");
    fill.className = "component-weight-fill";
    fill.style.width = `${value === null ? 0 : Math.max(0, Math.min(1, value)) * 100}%`;
    segment.append(fill);
    stack.append(segment);
  }
  return stack;
}

function formatComponent(value) {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function renderEvents() {
  elements.actionList.replaceChildren(...session.events.map((event) => {
    const item = document.createElement("li");
    item.className = `action-row${event.side === "opponent" ? " is-opponent" : ""}`;

    const slot = document.createElement("span");
    slot.className = "action-slot";
    slot.textContent = String(event.slot).padStart(2, "0");

    const name = document.createElement("span");
    name.className = "action-name";
    name.append(renderChampionIcon(event.character, "action-champion-icon"));
    const character = document.createElement("span");
    character.textContent = event.character;
    name.append(character);

    const meta = document.createElement("span");
    meta.className = "action-meta";
    const side = document.createElement("span");
    side.className = "action-side";
    side.textContent = event.side === "you" ? "Your side" : "Opponent · revealed";
    const type = document.createElement("span");
    type.className = "action-type";
    type.textContent = event.type;
    meta.append(side, type);
    item.append(slot, name, meta);
    return item;
  }));
  elements.emptyBoard.hidden = session.events.length > 0;
}

function renderProgress() {
  const completed = session.score.completed;
  const total = session.opponentTurns;
  elements.progressLabel.textContent = `${completed} / ${total} calls`;
  elements.progressBar.style.width = `${total ? (completed / total) * 100 : 0}%`;
}

function renderScore() {
  const score = session.score;
  elements.scoreValue.textContent = score.value === null ? "—" : String(score.value);
  elements.scoreUnit.textContent = score.value === null ? "" : "%";
  elements.scoreProgress.textContent = score.completed
    ? `${score.completed} of ${session.opponentTurns} opponent actions committed.`
    : "No opponent calls committed yet.";
  elements.scoreType.textContent = score.actionTypeAverage === null ? "—" : `${score.actionTypeAverage} / 50`;
  elements.scoreCharacter.textContent = score.characterAverage === null ? "—" : `${score.characterAverage} / 50`;
  elements.scoreTypeBar.style.width = `${score.actionTypeAverage ?? 0}%`;
  elements.scoreCharacterBar.style.width = `${score.characterAverage ?? 0}%`;
}

function renderReveal() {
  const reveal = session.lastReveal;
  elements.revealCard.hidden = !reveal;
  if (!reveal) return;

  elements.revealSlot.textContent = String(reveal.slot).padStart(2, "0");
  elements.revealType.textContent = reveal.actual.type;
  elements.revealIcon.replaceChildren(renderChampionIcon(reveal.actual.character, "reveal-champion-icon"));
  elements.revealCharacter.textContent = reveal.actual.character;
  elements.revealPoints.textContent = String(reveal.score.total);
  elements.revealSummary.textContent = reveal.score.total === 100
    ? "Exact historical-action match"
    : reveal.score.total === 0
      ? "No component matched this action"
      : "Partial historical-action match";
  elements.typeResult.textContent = `${reveal.score.actionTypeMatch ? "Matched" : "Did not match"} · ${reveal.score.actionTypePoints} / 50`;
  elements.characterResult.textContent = `${reveal.score.characterMatch ? "Matched" : "Did not match"} · ${reveal.score.characterPoints} / 50`;
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function hideError(element) {
  element.textContent = "";
  element.hidden = true;
}

elements.startButton.addEventListener("click", startRun);
elements.newRunButton.addEventListener("click", () => {
  clearTimeout(teamItemsTimer);
  session = null;
  elements.character.value = "";
  elements.championSearch.value = "";
  elements.play.hidden = true;
  elements.setup.hidden = false;
  elements.startButton.disabled = false;
  hideError(elements.setupError);
  renderDraftState(null);
  elements.coachItems.replaceChildren();
  elements.opponentItems.replaceChildren();
  elements.teamItemsStatus.textContent = "Start a draft run to see item recommendations.";
  hideError(elements.teamItemsError);
  renderChampionPicker();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
elements.gridGameSelect.addEventListener("change", renderGridGameSelection);
elements.gridIncludeInvalid.addEventListener("change", () => {
  elements.gridReplayResult.hidden = true;
  hideError(elements.gridReplayError);
  loadGridGames().catch((error) => showError(elements.gridReplayError, error.message));
});
elements.gridLoadGame.addEventListener("click", loadGridReplay);
elements.gridFileUpload.addEventListener("change", uploadGridFile);
elements.gridUploadGameSelect.addEventListener("change", renderUploadedGridGame);
elements.loadSampleButton.addEventListener("click", loadSampleReplay);
elements.forecastForm.addEventListener("submit", submitForecast);
elements.championSearch.addEventListener("input", renderChampionPicker);
elements.championDetailClose.addEventListener("click", closeChampionDetails);
elements.championDrawer.addEventListener("click", (event) => {
  if (event.target === elements.championDrawer) closeChampionDetails();
});
elements.itemDetailClose.addEventListener("click", closeItemDetails);
elements.itemDrawer.addEventListener("click", (event) => {
  if (event.target === elements.itemDrawer) closeItemDetails();
});
document.addEventListener("keydown", (event) => {
  handleDrawerKeydown(event);
  handleItemDrawerKeydown(event);
});

loadGames();
loadGridReplayStatus();
loadProfile();
loadChampions();
loadItemCatalog();