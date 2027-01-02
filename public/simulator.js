import { enhanceSliders } from "./slider.js";

const scenarioQuery = new URLSearchParams(window.location.search);
const scenarioRequested = scenarioQuery.has("scenario");
const scenarioParameter = scenarioQuery.get("scenario");
const roles = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];
const elements = {
  playBlue: document.querySelector("#play-blue"),
  playRed: document.querySelector("#play-red"),
  intentEscort: document.querySelector("#intent-escort"),
  intentLane: document.querySelector("#intent-lane"),
  intentPlaystyle: document.querySelector("#intent-playstyle"),
  gameMasterMode: document.querySelector("#mode-gamemaster"),
  manualMode: document.querySelector("#mode-manual"),
  fearlessMode: document.querySelector("#fearless-mode"),
  fearlessSeriesStatus: document.querySelector("#fearless-series-status"),
  resetFearlessSeries: document.querySelector("#reset-fearless-series"),
  startDraft: document.querySelector("#start-draft"),
  copyDraft: document.querySelector("#copy-draft"),
  loadStatus: document.querySelector("#simulator-load-status"),
  error: document.querySelector("#simulator-error"),
  turnMarker: document.querySelector("#turn-marker-dot"),
  phaseLabel: document.querySelector("#draft-phase-label"),
  turnTitle: document.querySelector("#turn-title"),
  turnDescription: document.querySelector("#turn-description"),
  progress: document.querySelector("#draft-progress"),
  liveProjection: document.querySelector("#live-projection"),
  liveDraftBar: document.querySelector("#live-draft-bar"),
  liveDraftPercent: document.querySelector("#live-draft-pct"),
  liveItemPercent: document.querySelector("#live-item-pct"),
  liveGankPercent: document.querySelector("#live-gank-pct"),
  liveIntentScore: document.querySelector("#live-intent-score"),
  liveConflict: document.querySelector("#live-conflict"),
  blueSideLabel: document.querySelector("#blue-side-label"),
  redSideLabel: document.querySelector("#red-side-label"),
  blueBanCount: document.querySelector("#blue-ban-count"),
  redBanCount: document.querySelector("#red-ban-count"),
  blueBans: document.querySelector("#blue-bans"),
  redBans: document.querySelector("#red-bans"),
  bluePicks: document.querySelector("#blue-picks"),
  redPicks: document.querySelector("#red-picks"),
  pickPanel: document.querySelector("#pick-panel"),
  pickPhaseLabel: document.querySelector("#pick-phase-label"),
  pickPanelTitle: document.querySelector("#pick-panel-title"),
  suggestedRole: document.querySelector("#suggested-role"),
  search: document.querySelector("#champion-search"),
  roleFilters: document.querySelector("#role-filters"),
  gridStatus: document.querySelector("#champion-grid-status"),
  grid: document.querySelector("#champion-grid"),
  preview: document.querySelector("#champion-preview"),
  previewSplash: document.querySelector("#preview-splash"),
  previewName: document.querySelector("#preview-name"),
  previewMeta: document.querySelector("#preview-meta"),
  previewScore: document.querySelector("#preview-score"),
  previewReasons: document.querySelector("#preview-reasons"),
  previewCoreItems: document.querySelector("#preview-core-items"),
  draftComplete: document.querySelector("#draft-complete"),
  postDraftAnalysis: document.querySelector("#post-draft-analysis"),
  analysisPerspective: document.querySelector("#analysis-perspective"),
  analysisDraftPercent: document.querySelector("#analysis-draft-percent"),
  analysisDraftSource: document.querySelector("#analysis-draft-source"),
  analysisItemsPercent: document.querySelector("#analysis-items-percent"),
  analysisItemsSource: document.querySelector("#analysis-items-source"),
  analysisGankPercent: document.querySelector("#analysis-gank-percent"),
  analysisGankSource: document.querySelector("#analysis-gank-source"),
  analysisMethodology: document.querySelector("#analysis-methodology"),
  analysisLimitations: document.querySelector("#analysis-limitations"),
  analysisTips: document.querySelector("#analysis-tips"),
  analysisGameAnalysis: document.querySelector("#analysis-game-analysis"),
  cornerDraftMessages: document.querySelector("#corner-draft-messages"),
  cornerItemAdvice: document.querySelector("#corner-item-advice"),
  cornerGanking: document.querySelector("#corner-ganking"),
  cornerCounterplay: document.querySelector("#corner-counterplay"),
  cornerMinions: document.querySelector("#corner-minions"),
  cornerMonsters: document.querySelector("#corner-monsters"),
  escortRecommendation: document.querySelector("#escort-recommendation"),
  escortSupport: document.querySelector("#escort-support"),
  escortRationale: document.querySelector("#escort-rationale"),
  escortAlternative: document.querySelector("#escort-alternative"),
  escortItemContext: document.querySelector("#escort-item-context"),
  escortSource: document.querySelector("#escort-source"),
  escortStateBoundary: document.querySelector("#escort-state-boundary"),
  intentAlignmentScore: document.querySelector("#intent-alignment-score"),
  intentAlignmentSource: document.querySelector("#intent-alignment-source"),
  intentAlignmentBreakdown: document.querySelector("#intent-alignment-breakdown"),
  intentAlignmentConflicts: document.querySelector("#intent-alignment-conflicts"),
  intentAlignmentNotes: document.querySelector("#intent-alignment-notes"),
  summaryStatus: document.querySelector("#draft-summary-status"),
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
};

let championCatalog = {};
let itemCatalog = {};
let session = null;
let livePreview = null;
let selectedSide = "blue";
let selectedMode = "gamemaster";
let selectedCoachIntent = { preferredEscort: "Auto", priorityLane: "Auto", playstyle: "Auto" };
let selectedRole = "ALL";
let previewName = null;
let busy = false;
let drawerReturnFocus = null;
const previewCache = new Map();
const SERIES_STORAGE_KEY = "c9-fearless-simulator-series-v1";

function readFearlessSeries() {
  try {
    const stored = JSON.parse(localStorage.getItem(SERIES_STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((game) => Array.isArray(game?.actions)) : [];
  } catch {
    return [];
  }
}

let fearlessSeriesGames = readFearlessSeries();

function saveFearlessSeries() {
  try {
    localStorage.setItem(SERIES_STORAGE_KEY, JSON.stringify(fearlessSeriesGames));
  } catch {
    elements.fearlessSeriesStatus.textContent = "Series history is available until this page is closed.";
  }
}

function rememberCompletedGame(completedSession) {
  if (!completedSession?.finished || !completedSession.sessionId
    || fearlessSeriesGames.some((game) => game.sessionId === completedSession.sessionId)) return;
  fearlessSeriesGames = [...fearlessSeriesGames, {
    sessionId: completedSession.sessionId,
    actions: completedSession.actions.map(({ step, side, type, champion, role }) => ({ step, side, type, champion, role })),
  }];
  saveFearlessSeries();
}

function renderFearlessSeriesStatus() {
  const gameNumber = fearlessSeriesGames.length + 1;
  const previous = fearlessSeriesGames.length;
  elements.fearlessSeriesStatus.textContent = `Game ${gameNumber} · ${previous} previous game${previous === 1 ? "" : "s"} · ${elements.fearlessMode.value === "soft" ? "Soft" : "Hard"} Fearless`;
  elements.resetFearlessSeries.hidden = previous === 0 && !session?.finished;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`);
  return payload;
}

function showError(message) {
  elements.error.textContent = message;
  elements.error.hidden = false;
}

function hideError() {
  elements.error.textContent = "";
  elements.error.hidden = true;
}

function iconElement(championName, className = "") {
  const champion = championCatalog[championName];
  const image = document.createElement("img");
  image.className = className;
  image.alt = "";
  image.width = 48;
  image.height = 48;
  if (champion?.squareIconUrl) {
    image.src = champion.squareIconUrl;
    image.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = "champion-icon-fallback";
      fallback.textContent = championName.slice(0, 1);
      image.replaceWith(fallback);
    }, { once: true });
  } else {
    image.remove();
    const fallback = document.createElement("span");
    fallback.className = `champion-icon-fallback ${className}`;
    fallback.textContent = championName.slice(0, 1);
    return fallback;
  }
  return image;
}

function setSelectedSide(side) {
  selectedSide = side;
  elements.playBlue.classList.toggle("is-selected", side === "blue");
  elements.playRed.classList.toggle("is-selected", side === "red");
  elements.playBlue.setAttribute("aria-pressed", String(side === "blue"));
  elements.playRed.setAttribute("aria-pressed", String(side === "red"));
}

function setSelectedMode(mode) {
  selectedMode = mode;
  elements.gameMasterMode.classList.toggle("is-selected", mode === "gamemaster");
  elements.manualMode.classList.toggle("is-selected", mode === "manual");
  elements.gameMasterMode.setAttribute("aria-pressed", String(mode === "gamemaster"));
  elements.manualMode.setAttribute("aria-pressed", String(mode === "manual"));
}

function setBusy(isBusy) {
  busy = isBusy;
  elements.startDraft.disabled = isBusy || !Object.keys(championCatalog).length || Boolean(session && !session.finished);
  elements.copyDraft.disabled = isBusy || !session;
  elements.playBlue.disabled = isBusy || Boolean(session && !session.finished);
  elements.playRed.disabled = isBusy || Boolean(session && !session.finished);
  elements.gameMasterMode.disabled = isBusy || Boolean(session && !session.finished);
  elements.manualMode.disabled = isBusy || Boolean(session && !session.finished);
  elements.fearlessMode.disabled = isBusy || Boolean(session && !session.finished);
  elements.resetFearlessSeries.disabled = isBusy || Boolean(session && !session.finished);
  document.querySelectorAll("#champion-grid button, .role-swap-select").forEach((control) => {
    control.disabled = isBusy || control.dataset.locked === "true";
  });
  document.querySelectorAll(".intent-select:not(#fearless-mode)").forEach((control) => {
    control.disabled = isBusy;
  });
}

async function loadCatalogs() {
  try {
    const [championData, itemData] = await Promise.all([
      request("/api/simulator/champions"),
      request("/api/items"),
    ]);
    championCatalog = championData.champions ?? {};
    itemCatalog = itemData.items ?? {};
    elements.loadStatus.textContent = `${Object.keys(championCatalog).length} champions · ${Object.keys(itemCatalog).length} items · Data Dragon ${championData.version ?? itemData.version ?? ""}`;
    if (!itemData.itemCatalogAvailable) elements.loadStatus.textContent += " · Item data unavailable";
    elements.startDraft.disabled = false;
    render();
  } catch (error) {
    elements.loadStatus.textContent = "Champion or item catalogs could not be loaded.";
    showError(error.message);
  }
}

async function startDraft() {
  if (session && !session.finished) return;
  hideError();
  rememberCompletedGame(session);
  if (fearlessSeriesGames.length >= 20) {
    showError("Fearless history supports 20 previous games. Reset the series before starting another.");
    return;
  }
  setBusy(true);
  elements.turnTitle.textContent = "Setting up the draft…";
  elements.turnDescription.textContent = "Loading the tournament sequence and available champion pool.";
  try {
    const started = await request("/api/simulator/sessions", {
      method: "POST",
      body: JSON.stringify({
        userSide: selectedSide,
        mode: selectedMode,
        fearlessMode: elements.fearlessMode.value,
        previousGames: fearlessSeriesGames.map(({ actions }) => ({ actions })),
        coachIntent: selectedCoachIntent,
      }),
    });
    if (started.mode === "gamemaster" && started.actions?.length) {
      elements.turnTitle.textContent = "GameMaster is drafting…";
      elements.turnMarker.classList.add("is-thinking");
      await new Promise((resolve) => setTimeout(resolve, 750));
      elements.turnMarker.classList.remove("is-thinking");
    }
    session = started;
    livePreview = null;
    selectedCoachIntent = { ...started.coachIntent };
    renderFearlessSeriesStatus();
    render();
    await refreshLiveProjection();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
    render();
  }
}

async function updateCoachIntent() {
  selectedCoachIntent = {
    preferredEscort: elements.intentEscort.value,
    priorityLane: elements.intentLane.value,
    playstyle: elements.intentPlaystyle.value,
  };
  if (!session) return;
  hideError();
  setBusy(true);
  try {
    session = await request("/api/simulator/intent", {
      method: "POST",
      body: JSON.stringify({ sessionId: session.sessionId, coachIntent: selectedCoachIntent }),
    });
    livePreview = null;
    render();
    await refreshLiveProjection();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

async function refreshLiveProjection() {
  if (!session || session.finished) {
    livePreview = null;
    renderLiveProjection();
    return;
  }
  try {
    livePreview = await request("/api/simulator/preview", {
      method: "POST",
      body: JSON.stringify({ sessionId: session.sessionId }),
    });
    renderLiveProjection();
  } catch (error) {
    livePreview = null;
    elements.liveProjection.hidden = false;
    elements.liveDraftPercent.textContent = "—";
    elements.liveDraftBar.style.width = "0%";
    elements.liveConflict.textContent = `Live projection unavailable: ${error.message}`;
    elements.liveConflict.hidden = false;
  }
}

function renderLiveProjection() {
  elements.liveProjection.hidden = !session || session.finished;
  if (elements.liveProjection.hidden) return;
  const projection = livePreview?.liveProjection;
  if (!projection) {
    elements.liveDraftPercent.textContent = "—";
    elements.liveDraftBar.style.width = "0%";
    elements.liveItemPercent.textContent = "Not enough draft picks";
    elements.liveGankPercent.textContent = "Not enough draft picks";
    elements.liveIntentScore.textContent = "—";
    elements.liveConflict.hidden = true;
    return;
  }
  const draftPct = Math.max(0, Math.min(100, Number(projection.draftWinPct)));
  elements.liveDraftPercent.textContent = `${draftPct.toFixed(1)}%`;
  elements.liveDraftBar.style.width = `${draftPct}%`;
  elements.liveItemPercent.textContent = projection.fullItemWinPct === null
    ? "Not enough draft picks" : `${projection.fullItemWinPct}%`;
  elements.liveGankPercent.textContent = projection.gankingWinPct === null
    ? "Not enough draft picks" : `${projection.gankingWinPct}%`;
  elements.liveIntentScore.textContent = livePreview.intentPreview
    ? `${livePreview.intentPreview.score}/100 · heuristic`
    : "Not set";
  const conflict = livePreview.intentPreview?.nearestConflict;
  elements.liveConflict.textContent = conflict ?? "";
  elements.liveConflict.hidden = !conflict;
}

async function submitAction(actionType, championName, role = null, side = null) {
  if (!session || busy) return;
  hideError();
  const oldActionCount = session.actions.length;
  const payload = { sessionId: session.sessionId, actionType, championName };
  if (side || session.turn?.side) payload.side = side ?? session.turn.side;
  if (role) payload.role = role;
  setBusy(true);
  if (actionType !== "role" && session.mode === "gamemaster") {
    elements.turnTitle.textContent = "GameMaster is drafting…";
    elements.turnDescription.textContent = "GameMaster is evaluating available options against the visible draft.";
    elements.turnMarker.classList.add("is-thinking");
  }
  try {
    const updated = await request("/api/simulator/action", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (session.mode === "gamemaster" && actionType !== "role" && updated.actions.length > oldActionCount + 1) {
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    session = updated;
    rememberCompletedGame(session);
    livePreview = null;
    render();
    await refreshLiveProjection();
  } catch (error) {
    showError(error.message);
    render();
  } finally {
    elements.turnMarker.classList.remove("is-thinking");
    setBusy(false);
  }
}

function makeBanSlot(action, side) {
  const slot = document.createElement("div");
  slot.className = `ban-slot${action ? " is-banned" : " is-empty"}`;
  if (!action) {
    slot.setAttribute("aria-label", "Empty ban slot");
    slot.textContent = "—";
    return slot;
  }
  const champion = championCatalog[action.champion];
  slot.setAttribute("aria-label", `${action.champion} banned by ${side}${action.reason ? `: ${action.reason}` : ""}`);
  slot.title = action.reason || `${action.champion} banned`;
  slot.append(iconElement(action.champion, "ban-icon"));
  const name = document.createElement("span");
  name.textContent = champion?.displayName ?? action.champion;
  slot.append(name);
  return slot;
}

function makeItemButton(recommendation, kind, pick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `sim-item-icon sim-item-${kind}`;
  button.setAttribute("aria-label", `Details: ${recommendation.name}, ${recommendation.reasonDetails ?? recommendation.reason ?? kind}`);
  button.title = `${recommendation.name} — ${recommendation.reasonDetails ?? recommendation.reason ?? kind}`;
  const image = document.createElement("img");
  image.src = recommendation.iconUrl;
  image.alt = "";
  image.width = 32;
  image.height = 32;
  image.addEventListener("error", () => {
    const fallback = document.createElement("span");
    fallback.className = "item-icon-fallback";
    fallback.textContent = recommendation.name.slice(0, 1);
    image.replaceWith(fallback);
  }, { once: true });
  button.append(image);
  button.addEventListener("click", () => openItemDetails(recommendation, pick, button));
  return button;
}

function makeItemGroups(pick) {
  const groups = document.createElement("div");
  groups.className = "sim-pick-item-groups";
  for (const [label, entries, kind] of [
    ["Core", pick.items?.coreItems, "core"],
    ["Counter", pick.items?.counterItems, "counter"],
    ["Team", pick.items?.teamSynergyItems, "team"],
  ]) {
    const group = document.createElement("div");
    group.className = "sim-pick-item-group";
    const title = document.createElement("span");
    title.className = "sim-item-group-label";
    title.textContent = label;
    group.append(title);
    if (entries?.length) {
      const icons = document.createElement("div");
      icons.className = "sim-pick-item-icons";
      for (const entry of entries) icons.append(makeItemButton(entry, kind, pick));
      group.append(icons);
    } else {
      const empty = document.createElement("span");
      empty.className = "sim-item-empty";
      empty.textContent = label === "Core" && !Object.keys(itemCatalog).length ? "Unavailable" : "—";
      group.append(empty);
    }
    groups.append(group);
  }
  return groups;
}

function makeRoleSlot(role, pick, side) {
  const slot = document.createElement("article");
  slot.className = `role-slot${pick ? " is-filled" : " is-empty"}`;
  slot.dataset.role = role.toLocaleLowerCase("en-US");
  if (!pick) {
    const roleLabel = document.createElement("span");
    roleLabel.className = "role-slot-label";
    roleLabel.textContent = role;
    const awaiting = document.createElement("span");
    awaiting.className = "role-slot-awaiting";
    awaiting.textContent = "Awaiting pick";
    slot.append(roleLabel, awaiting);
    return slot;
  }

  slot.setAttribute("aria-label", `${pick.champion} in ${pick.role} for ${side}`);
  const art = document.createElement("img");
  art.className = "role-card-art";
  art.src = championCatalog[pick.champion]?.loadingUrl ?? "";
  art.alt = "";
  art.loading = "lazy";
  art.addEventListener("error", () => art.classList.add("is-missing"), { once: true });
  slot.append(art);

  const overlay = document.createElement("div");
  overlay.className = "role-card-overlay";
  const head = document.createElement("div");
  head.className = "role-card-head";
  head.append(iconElement(pick.champion, "role-card-icon"));
  const championName = document.createElement("strong");
  championName.textContent = championCatalog[pick.champion]?.displayName ?? pick.champion;
  head.append(championName);
  overlay.append(head);

  const roleRow = document.createElement("div");
  roleRow.className = "role-card-role-row";
  const roleBadge = document.createElement("span");
  roleBadge.className = "role-badge";
  roleBadge.textContent = pick.role;
  roleRow.append(roleBadge);
  if (session?.mode === "manual" || side === session?.userSide) {
    const selector = document.createElement("select");
    selector.className = "role-swap-select";
    selector.setAttribute("aria-label", `Change ${pick.champion} role`);
    for (const candidateRole of roles) {
      const option = document.createElement("option");
      option.value = candidateRole;
      option.textContent = candidateRole;
      option.selected = candidateRole === pick.role;
      selector.append(option);
    }
    selector.addEventListener("change", () => submitAction("role", pick.champion, selector.value, side));
    roleRow.append(selector);
  }
  overlay.append(roleRow);
  if (pick.reason) {
    const reason = document.createElement("p");
    reason.className = "role-card-reason";
    reason.textContent = pick.reason;
    overlay.append(reason);
  }
  overlay.append(makeItemGroups(pick));
  slot.append(overlay);
  return slot;
}

function renderTeam(side) {
  const bans = session?.[`${side}Bans`] ?? [];
  const picks = session?.[`${side}Picks`] ?? [];
  const banContainer = elements[`${side}Bans`];
  const pickContainer = elements[`${side}Picks`];
  banContainer.replaceChildren(...Array.from({ length: 5 }, (_, index) => makeBanSlot(bans[index], side)));
  pickContainer.replaceChildren(...roles.map((role) => (
    makeRoleSlot(role, picks.find((pick) => pick.role === role), side)
  )));
  elements[`${side}BanCount`].textContent = `${bans.length} / 5`;
  elements[`${side}SideLabel`].textContent = session
    ? session.mode === "manual" ? "MANUAL" : side === session.userSide ? "COACH" : "GAMEMASTER"
    : "—";
}

function renderTurn() {
  const turn = session?.turn;
  elements.progress.textContent = `${session?.cursor ?? 0} / 20`;
  elements.pickPanel.hidden = !session || session.finished || !turn || !turn.isUserTurn;
  elements.draftComplete.hidden = !session?.finished;
  if (!session) {
    elements.phaseLabel.textContent = "READY TO DRAFT";
    elements.turnTitle.textContent = "Choose a side and start a draft.";
    elements.turnDescription.textContent = "Tournament sequence: 10 bans, then 10 picks across both teams.";
    elements.turnMarker.classList.remove("is-blue", "is-red", "is-thinking");
    return;
  }
  if (session.finished) {
    elements.phaseLabel.textContent = "DRAFT COMPLETE";
    elements.turnTitle.textContent = "Both teams are locked in.";
    elements.turnDescription.textContent = "Review the role assignments, item suggestions, heuristic analysis, and coaching guide.";
    elements.turnMarker.classList.remove("is-blue", "is-red", "is-thinking");
    return;
  }
  if (!turn) return;
  const phaseName = turn.phase === "ban1" ? "BAN PHASE 1"
    : turn.phase === "pick1" ? "PICK PHASE 1"
      : turn.phase === "ban2" ? "BAN PHASE 2" : "PICK PHASE 2";
  elements.phaseLabel.textContent = `${phaseName} · ${turn.side.toLocaleUpperCase("en-US")} TO ${turn.action.toLocaleUpperCase("en-US")}`;
  const actingSide = turn.side.toLocaleUpperCase("en-US");
  elements.turnTitle.textContent = session.mode === "manual"
    ? `Manual Draftpick · ${actingSide} ${turn.action}${turn.action === "pick" ? ` · ${turn.role} suggested` : ""}`
    : `Your ${turn.action}${turn.action === "pick" ? ` · ${turn.role} suggested` : ""}`;
  elements.turnDescription.textContent = session.mode === "manual"
    ? turn.action === "ban"
      ? `Select a champion for ${actingSide}; the next scheduled side will then act.`
      : `Choose a champion for ${turn.role} on ${actingSide}; roles cannot be duplicated on one team.`
    : turn.action === "ban"
      ? "Choose one champion to remove from the shared pool. GameMaster resolves its scheduled bans automatically."
      : `Choose a champion for ${turn.role}; GameMaster handles the opposing side's scheduled actions.`;
  elements.turnMarker.classList.toggle("is-blue", turn.side === "blue");
  elements.turnMarker.classList.toggle("is-red", turn.side === "red");
  elements.pickPhaseLabel.textContent = `${turn.action.toLocaleUpperCase("en-US")} ${turn.phase.toLocaleUpperCase("en-US")} · ${session.mode === "manual" ? `${actingSide} MANUAL TURN` : "YOUR TURN"}`;
  elements.pickPanelTitle.textContent = turn.action === "ban" ? "Choose a champion to ban" : "Choose a champion to pick";
  elements.suggestedRole.textContent = turn.action === "pick" ? `Suggested role · ${turn.role}` : "Ban any available champion";
}

function filteredChampions() {
  const query = elements.search.value.trim().toLocaleLowerCase("en-US");
  const actingSide = session?.turn?.side ?? session?.userSide ?? selectedSide;
  const sideAvailability = session?.availabilityBySide?.[actingSide] ?? {};
  return Object.entries(championCatalog)
    .filter(([name, champion]) => (!query || `${name} ${champion.displayName} ${(champion.roles ?? []).join(" ")}`.toLocaleLowerCase("en-US").includes(query))
      && (selectedRole === "ALL" || (champion.roles ?? []).includes(selectedRole)))
    .map(([name, champion]) => [name, champion, sideAvailability[name] ?? {
      available: (session?.availableChampions ?? []).includes(name),
      lockReason: null,
    }])
    .sort(([left], [right]) => left.localeCompare(right, "en-US"));
}

function updateRoleFilter(role) {
  selectedRole = role;
  elements.roleFilters.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.role === role));
  });
  renderGrid();
}

function renderGrid() {
  const champions = filteredChampions();
  const availableCount = champions.filter(([, , availability]) => availability.available).length;
  const lockedCount = champions.length - availableCount;
  elements.gridStatus.textContent = `${availableCount} available · ${lockedCount} locked for this side. Hover a locked champion to see why; arrow keys move through available champions.`;
  const firstAvailable = champions.findIndex(([, , availability]) => availability.available);
  elements.grid.replaceChildren(...champions.map(([name, champion, availability], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `champion-grid-cell${availability.available ? "" : " is-locked"}`;
    button.dataset.locked = String(!availability.available);
    button.disabled = busy || !availability.available;
    button.setAttribute("role", "gridcell");
    button.tabIndex = index === firstAvailable ? 0 : -1;
    const lockReason = availability.lockReason;
    const actingSide = session?.turn?.side ?? session?.userSide ?? selectedSide;
    const lockLabel = lockReason === "ban" ? "Banned in this draft"
      : lockReason === "pick" ? "Picked in this draft"
        : lockReason === "fearless-hard" ? "Hard Fearless: picked in a previous game; locked for both teams"
          : lockReason === "fearless-soft" ? `${actingSide === "red" ? "Red" : "Blue"} Soft Fearless: this side picked the champion in a previous game`
            : "Unavailable";
    const roleLabel = (champion.roles ?? []).join(", ") || "role unspecified";
    button.setAttribute("aria-label", `${champion.displayName}, ${roleLabel}${availability.available ? "" : `, locked: ${lockLabel}`}`);
    button.title = `${champion.displayName} · ${(champion.roles ?? []).join(", ")}`;
    if (!availability.available) button.title += ` · Locked: ${lockLabel}`;
    if (session?.turn?.action === "pick" && (champion.roles ?? []).includes(session.turn.role)) {
      button.classList.add("is-suggested-role");
      button.title += " · suggested role";
    }
    button.append(iconElement(name, "champion-grid-icon"));
    const label = document.createElement("span");
    label.textContent = champion.displayName;
    button.append(label);
    button.addEventListener("pointerenter", () => showPreview(name));
    button.addEventListener("focus", () => showPreview(name));
    button.addEventListener("click", () => {
      if (!availability.available) return;
      const turn = session?.turn;
      const role = turn?.action === "pick"
        ? selectedRole === "ALL" ? turn.role : selectedRole
        : null;
      submitAction(turn?.action, name, role);
    });
    return button;
  }));
  if (!champions.length) {
    const empty = document.createElement("p");
    empty.className = "sim-grid-empty";
    empty.textContent = "No available champions match those filters.";
    elements.grid.append(empty);
  }
}

function currentPreviewRole(champion) {
  if (selectedRole !== "ALL") return selectedRole;
  return session?.turn?.role ?? champion.roles?.[0] ?? "MID";
}

function queryForPreview(name, role) {
  const actingSide = session?.turn?.side ?? session?.userSide ?? "blue";
  const opponentSide = actingSide === "blue" ? "red" : "blue";
  const sidePicks = session?.[`${actingSide}Picks`] ?? [];
  const opponentPicks = session?.[`${opponentSide}Picks`] ?? [];
  const laneOpponent = opponentPicks.find((pick) => pick.role === role)?.champion;
  const query = new URLSearchParams({
    role,
    allies: sidePicks.map((pick) => pick.champion).join(","),
    enemies: opponentPicks.map((pick) => pick.champion).join(","),
  });
  if (laneOpponent) query.set("laneOpponent", laneOpponent);
  return { query, laneOpponent };
}

async function showPreview(name) {
  const champion = championCatalog[name];
  if (!champion) return;
  previewName = name;
  const role = currentPreviewRole(champion);
  const { query, laneOpponent } = queryForPreview(name, role);
  elements.preview.hidden = false;
  elements.previewName.textContent = champion.displayName;
  elements.previewMeta.textContent = [
    (champion.roles ?? []).join(" · ") || "Role not mapped",
    (champion.archetypes ?? []).join(" · ") || "Archetype not mapped",
    `Threats: ${(champion.threatTags ?? []).join(" · ") || "none listed"}`,
  ].join(" · ");
  elements.previewSplash.src = champion.splashUrl ?? "";
  elements.previewSplash.alt = `${champion.displayName} splash art`;
  elements.previewScore.textContent = "Counter fit · calculating…";
  elements.previewReasons.textContent = laneOpponent ? `Lane context: ${laneOpponent}` : "Lane context: not picked yet";
  elements.previewCoreItems.replaceChildren();

  const cacheKey = `${name}:${role}:${laneOpponent ?? "none"}:${session?.cursor ?? 0}`;
  let result = previewCache.get(cacheKey);
  if (!result) {
    result = Promise.all([
      request(`/api/simulator/score/${encodeURIComponent(name)}?${query}`),
      request(`/api/simulator/items/${encodeURIComponent(name)}?${query}`),
    ]);
    previewCache.set(cacheKey, result);
    result.catch(() => previewCache.delete(cacheKey));
  }
  try {
    const [score, recommendation] = await result;
    if (previewName !== name) return;
    const components = score.components;
    elements.previewScore.textContent = `Counter fit · ${Math.round(score.total)} / 100 · ${role} · Lane ${Math.round(components.laneCounter * 100)} · Threat ${Math.round(components.threatFit * 100)} · Synergy ${Math.round(components.teamSynergy * 100)} · Comfort ${Math.round(components.comfort * 100)}`;
    elements.previewReasons.textContent = score.reasons.join(" ");
    for (const item of recommendation.coreItems ?? []) {
      const button = makeItemButton(item, "core", { champion: name, role });
      button.classList.add("preview-item-button");
      elements.previewCoreItems.append(button);
    }
  } catch (error) {
    if (previewName !== name) return;
    elements.previewScore.textContent = "Counter fit unavailable.";
    elements.previewReasons.textContent = error.message;
  }
}

function renderMatchupBar() {
  const blue = document.querySelector("#matchup-blue-picks");
  const red = document.querySelector("#matchup-red-picks");
  if (!blue || !red) return;
  const fill = (container, side) => {
    const track = container.querySelector("[data-slider-track]") ?? container;
    track.replaceChildren();
    const picks = session?.[`${side}Picks`] ?? [];
    for (const pick of picks) {
      const card = document.createElement("div");
      card.className = "matchup-pick";
      card.setAttribute("data-slider-item", "");
      card.setAttribute("role", "group");
      card.setAttribute("aria-label", `${pick.champion} · ${pick.role}`);
      card.title = `${pick.champion} · ${pick.role}`;
      const img = document.createElement("img");
      img.className = "matchup-pick-image";
      img.src = championCatalog[pick.champion]?.squareIconUrl ?? "";
      img.alt = pick.champion;
      img.title = `${pick.champion} · ${pick.role}`;
      card.append(img);
      track.append(card);
    }
  };
  fill(blue, "blue");
  fill(red, "red");
  enhanceSliders();
}

function markSliderItems(container) {
  for (const child of container?.children ?? []) child.setAttribute("data-slider-item", "");
}

function renderTextList(container, lines = []) {
  container.replaceChildren(...lines.map((line) => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  }));
}

function renderPostDraftAnalysis() {
  const analysis = session?.postDraftAnalysis;
  elements.postDraftAnalysis.hidden = !analysis?.finished;
  if (!analysis?.finished) return;
  elements.analysisPerspective.textContent = `Projection for ${analysis.perspectiveSide.toLocaleUpperCase("en-US")} side. These are model scores, not actual win probabilities.`;
  elements.analysisDraftPercent.textContent = `${analysis.draftWinPct}%`;
  elements.analysisDraftSource.textContent = `Source: ${analysis.projectionSources?.draftWinPct?.source === "empirical" ? "Empirical" : "Heuristic"}`;
  elements.analysisItemsPercent.textContent = `${analysis.fullItemWinPct}%`;
  elements.analysisItemsSource.textContent = `Source: ${analysis.projectionSources?.fullItemWinPct?.source === "empirical" ? "Empirical" : "Heuristic"}`;
  elements.analysisGankPercent.textContent = `${analysis.gankingWinPct}%`;
  elements.analysisGankSource.textContent = `Source: ${analysis.projectionSources?.gankingWinPct?.source === "empirical" ? "Empirical" : "Heuristic"}`;
  elements.analysisMethodology.textContent = analysis.methodology;
  renderTextList(elements.analysisLimitations, analysis.limitations);
  renderTextList(elements.analysisTips, analysis.tipsAndTricks);
  renderTextList(elements.analysisGameAnalysis, analysis.gameAnalysis);
  const corner = analysis.coachesCorner;
  renderTextList(elements.cornerDraftMessages, corner.draftMessages);
  const itemAdvice = corner.itemRecommendations?.length
    ? corner.itemRecommendations.map((entry) => {
      const names = (items) => items?.length ? items.map((item) => item.name ?? item.id).join(", ") : "not available";
      return `${entry.role} · ${entry.champion} — Core: ${names(entry.coreItems)}; Counter: ${names(entry.counterItems)}; Team synergy: ${names(entry.teamSynergyItems)}.`;
    })
    : corner.itemAdvice;
  renderTextList(elements.cornerItemAdvice, itemAdvice);
  renderTextList(elements.cornerGanking, corner.gankingGuide);
  renderTextList(elements.cornerCounterplay, corner.enemyDraftCounterplay);
  renderTextList(elements.cornerMinions, corner.minionMonsterGuide.minions);
  renderTextList(elements.cornerMonsters, corner.minionMonsterGuide.monsters);
  markSliderItems(document.querySelector(".coach-corner .analysis-columns"));
  elements.escortRecommendation.textContent = corner.gameplayEscort.recommendation;
  elements.escortSupport.textContent = corner.gameplayEscort.support
    ? ` · ${corner.gameplayEscort.support}`
    : " · no support pick assigned";
  elements.escortRationale.textContent = corner.gameplayEscort.rationale;
  elements.escortAlternative.textContent = corner.gameplayEscort.alternative;
  elements.escortItemContext.textContent = corner.gameplayEscort.itemContext;
  elements.escortSource.textContent = `${corner.gameplayEscort.source === "empirical" ? "Empirical GRID telemetry" : "Heuristic draft-only fallback"}${Number.isFinite(corner.gameplayEscort.sampleSize) ? ` · sample n=${corner.gameplayEscort.sampleSize}` : ""}${corner.gameplayEscort.fallbackReason ? ` · ${corner.gameplayEscort.fallbackReason.replaceAll("_", " ")}` : ""}`;
  elements.escortStateBoundary.textContent = corner.gameplayEscort.stateBoundary;
  const alignment = analysis.intentAlignment ?? corner.intentAlignment;
  elements.intentAlignmentScore.textContent = `${Math.round(alignment?.score ?? 100)} / 100`;
  elements.intentAlignmentSource.textContent = `Source: ${alignment?.source === "empirical" ? "Empirical" : "Heuristic"}`;
  const breakdown = alignment?.breakdown ?? {};
  const descriptions = [
    ["Escort", breakdown.escort],
    ["Priority lane", breakdown.priorityLane],
    ["Playstyle", breakdown.playstyle],
  ].filter(([, value]) => value).map(([label, value]) => (
    `${label}: ${value.note} · ${value.supported ? "supported" : "conflict"} · ${Math.round(value.contribution ?? 0)}% contribution`
  ));
  renderTextList(elements.intentAlignmentBreakdown, descriptions);
  const conflicts = alignment?.conflicts?.map((conflict) => conflict.message) ?? [];
  renderTextList(elements.intentAlignmentConflicts, conflicts.length ? conflicts : ["No intent conflicts detected."]);
  elements.intentAlignmentNotes.textContent = alignment?.notes?.join(" ") ?? "Alignment is a heuristic planning aid.";
  enhanceSliders();
}

function render() {
  renderTurn();
  renderFearlessSeriesStatus();
  renderTeam("blue");
  renderTeam("red");
  if (session && !session.finished && session.turn?.isUserTurn) {
    renderGrid();
  } else {
    elements.grid.replaceChildren();
  }
  elements.copyDraft.disabled = !session || busy;
  elements.startDraft.disabled = busy || !Object.keys(championCatalog).length || Boolean(session && !session.finished);
  elements.playBlue.disabled = busy || Boolean(session && !session.finished);
  elements.playRed.disabled = busy || Boolean(session && !session.finished);
  elements.gameMasterMode.disabled = busy || Boolean(session && !session.finished);
  elements.manualMode.disabled = busy || Boolean(session && !session.finished);
  elements.fearlessMode.disabled = busy || Boolean(session && !session.finished);
  elements.resetFearlessSeries.disabled = busy || Boolean(session && !session.finished);
  if (session?.finished) elements.summaryStatus.textContent = "Copy draft summary is ready.";
  renderPostDraftAnalysis();
  renderMatchupBar();
  enhanceSliders();
}

function buildDraftSummary() {
  if (!session) return "No draft has been started.";
  const teamSummary = (side, label) => {
    const bans = session[`${side}Bans`].map((ban) => ban.champion).join(", ") || "None";
    const picks = session[`${side}Picks`]
      .sort((left, right) => roles.indexOf(left.role) - roles.indexOf(right.role))
      .map((pick) => `- ${pick.role}: ${pick.champion}${pick.reason ? ` — ${pick.reason}` : ""}`)
      .join("\n") || "- No picks yet";
    return `## ${label}\nBans: ${bans}\n${picks}`;
  };
  return [
    "# Freeform tournament draft",
    `Mode: ${session.modeLabel}`,
    `Player side: ${session.userSide.toLocaleUpperCase("en-US")}`,
    `Progress: ${session.cursor}/20 actions`,
    teamSummary("blue", "Blue side"),
    teamSummary("red", "Red side"),
    "\nCounter fit and post-draft percentages are training heuristics. Player comfort, item win rates, and match outcome guarantees are unavailable.",
  ].join("\n\n");
}

async function copyDraft() {
  try {
    await navigator.clipboard.writeText(buildDraftSummary());
    elements.summaryStatus.textContent = "Draft summary copied to clipboard.";
  } catch {
    elements.summaryStatus.textContent = "Clipboard access is unavailable in this browser.";
  }
}

function resetFearlessSeries() {
  if (session && !session.finished) return;
  fearlessSeriesGames = [];
  saveFearlessSeries();
  session = null;
  livePreview = null;
  previewCache.clear();
  render();
}

function renderItemStats(stats = {}) {
  const definitions = [
    ["FlatPhysicalDamageMod", "Attack damage"], ["FlatMagicDamageMod", "Ability power"],
    ["FlatArmor", "Armor"], ["FlatSpellBlock", "Magic resistance"], ["FlatHPPoolMod", "Health"],
    ["PercentAttackSpeedMod", "Attack speed", true], ["AbilityHaste", "Ability haste"],
    ["FlatCritChanceMod", "Critical strike", true], ["FlatMovementSpeedMod", "Movement speed"],
  ];
  elements.itemDetailStats.replaceChildren();
  for (const [key, label, percentage] of definitions) {
    const value = Number(stats[key] ?? 0);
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
    empty.textContent = "No combat stats listed.";
    elements.itemDetailStats.append(empty);
  }
}

function safeDescription(description) {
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

function renderBuildPath(container, ids, context) {
  container.replaceChildren();
  if (!ids?.length) {
    const empty = document.createElement("span");
    empty.className = "item-detail-meta";
    empty.textContent = "No build path listed.";
    container.append(empty);
    return;
  }
  for (const id of ids) {
    const item = itemCatalog[String(id)];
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
    button.addEventListener("click", () => openItemDetails({ id, name: item?.name ?? `Item ${id}` }, context, button));
    container.append(button);
  }
}

function openItemDetails(recommendation, pick, trigger) {
  const item = itemCatalog[String(recommendation.id)];
  if (!item) {
    showError("Item details are unavailable because the item catalog did not load.");
    return;
  }
  drawerReturnFocus = trigger;
  elements.itemDetailIcon.src = item.iconUrl;
  elements.itemDetailTitle.textContent = item.name;
  elements.itemDetailGold.textContent = `${Number(item.gold?.total ?? 0).toLocaleString("en-US")} gold`;
  elements.itemDetailTags.textContent = (item.tags ?? []).join(" · ") || "No tags listed";
  elements.itemDetailStats.replaceChildren();
  renderItemStats(item.stats);
  elements.itemDetailDescription.replaceChildren(safeDescription(item.description));
  elements.itemDetailReason.textContent = recommendation.reasonDetails ?? recommendation.reason ?? "Recommended for this draft context.";
  elements.itemDetailCounters.textContent = recommendation.counters ? `Context: ${recommendation.counters}` : `${pick?.role ?? "Draft"}${pick?.laneOpponent ? ` · vs ${pick.laneOpponent}` : ""}`;
  renderBuildPath(elements.itemDetailFrom, item.from, pick);
  renderBuildPath(elements.itemDetailInto, item.into, pick);
  elements.itemDrawer.hidden = false;
  elements.itemDrawer.querySelector("[role='dialog']").focus();
}

function closeItemDrawer() {
  if (elements.itemDrawer.hidden) return;
  elements.itemDrawer.hidden = true;
  drawerReturnFocus?.focus();
}

async function loadHistoricalScenario(scenario) {
  const match = scenario?.match(/^game_([1-9]\d*)$/);
  const gameNumber = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(gameNumber)) {
    showError("This scenario link is invalid. Choose a recorded game from Scenario Setup.");
    return;
  }

  elements.loadStatus.textContent = `Loading recorded game ${gameNumber}…`;
  try {
    const gamesResponse = await fetch("/api/games");
    const gameData = await gamesResponse.json();
    if (!gamesResponse.ok) throw new Error(gameData.error ?? "Recorded games are unavailable.");
    if (!gameData.games?.some((game) => game.number === gameNumber)) {
      throw new Error(`Recorded game ${gameNumber} is unavailable. Choose a listed game from Scenario Setup.`);
    }

    const historyResponse = await fetch("/history");
    if (!historyResponse.ok) throw new Error("The historical draft board could not be loaded.");
    const historyDocument = new DOMParser().parseFromString(await historyResponse.text(), "text/html");
    const historicalShell = historyDocument.querySelector(".app-shell");
    const currentShell = document.querySelector(".app-shell");
    if (!historicalShell || !currentShell) throw new Error("The historical draft board is incomplete.");

    const fontStylesheet = historyDocument.querySelector('link[href*="fonts.googleapis.com"]');
    if (fontStylesheet) document.head.append(fontStylesheet.cloneNode(true));
    currentShell.replaceWith(historicalShell);
    document.title = "Historical Scenario · C9 Coach Lab";
    await import("/history.js");
  } catch (error) {
    const target = document.querySelector("#setup-error") ?? elements.error;
    target.textContent = error.message || "The selected scenario could not be loaded.";
    target.hidden = false;
    const status = document.querySelector("#simulator-load-status");
    if (status) status.textContent = "Scenario not loaded.";
  }
}

if (scenarioRequested) {
  void loadHistoricalScenario(scenarioParameter);
} else {
  elements.playBlue.addEventListener("click", () => setSelectedSide("blue"));
  elements.playRed.addEventListener("click", () => setSelectedSide("red"));
  for (const control of [elements.intentEscort, elements.intentLane, elements.intentPlaystyle]) {
    control.addEventListener("change", updateCoachIntent);
  }
  elements.gameMasterMode.addEventListener("click", () => setSelectedMode("gamemaster"));
  elements.manualMode.addEventListener("click", () => setSelectedMode("manual"));
  elements.fearlessMode.addEventListener("change", renderFearlessSeriesStatus);
  elements.resetFearlessSeries.addEventListener("click", resetFearlessSeries);
  elements.startDraft.addEventListener("click", startDraft);
  elements.copyDraft.addEventListener("click", copyDraft);
  elements.search.addEventListener("input", renderGrid);
  elements.roleFilters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-role]");
    if (button) updateRoleFilter(button.dataset.role);
  });
  elements.grid.addEventListener("keydown", (event) => {
    const button = event.target.closest("button.champion-grid-cell");
    if (!button || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...elements.grid.querySelectorAll("button.champion-grid-cell:not(:disabled)")];
    const index = buttons.indexOf(button);
    const columns = getComputedStyle(elements.grid).gridTemplateColumns.split(" ").length;
    const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1
      : event.key === "ArrowUp" ? -columns : columns;
    buttons[(index + offset + buttons.length) % buttons.length]?.focus();
  });
  elements.itemDetailClose.addEventListener("click", closeItemDrawer);
  elements.itemDrawer.addEventListener("click", (event) => {
    if (event.target === elements.itemDrawer) closeItemDrawer();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeItemDrawer();
  });

  setSelectedSide("blue");
  setSelectedMode("gamemaster");
  loadCatalogs();
}