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
  championDetailRoles: document.querySelector("#champion-detail-roles"),
  championDetailArchetypes: document.querySelector("#champion-detail-archetypes"),
  championPickContext: document.querySelector("#champion-pick-context"),
  championBanContext: document.querySelector("#champion-ban-context"),
  championContextNote: document.querySelector("#champion-context-note"),
  championDataDragonLink: document.querySelector("#champion-data-dragon-link"),
  revealIcon: document.querySelector("#reveal-icon"),
};

let games = [];
let session = null;
let profileData = null;
let championCatalog = new Map();
let drawerReturnFocus = null;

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
  } catch {
    championCatalog = new Map();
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

function openChampionDetails(name, trigger) {
  const info = getChampionInfo(name) ?? {};
  drawerReturnFocus = trigger;
  elements.championDetailIcon.replaceChildren(renderChampionIcon(name, "champion-detail-image"));
  elements.championDetailTitle.textContent = info.displayName ?? name;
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
  if (hasProfileCounts && info.profileBanCount >= 2) notes.push("Frequent ban target for this opponent.");
  if (hasProfileCounts && info.profilePickCount >= 3) notes.push("Comfort pick for this opponent.");
  elements.championContextNote.textContent = notes.join(" ");
  elements.championContextNote.hidden = notes.length === 0;
  if (info.squareIconUrl) {
    elements.championDataDragonLink.href = info.squareIconUrl;
    elements.championDataDragonLink.hidden = false;
  } else {
    elements.championDataDragonLink.removeAttribute("href");
    elements.championDataDragonLink.hidden = true;
  }
  elements.championDrawer.hidden = false;
  elements.championDetailClose.focus();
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
  const focusable = [...elements.championDrawer.querySelectorAll("button:not(:disabled), a[href]")]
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

  elements.decisionFormWrap.hidden = session.finished;
  elements.finishedMessage.hidden = !session.finished;
  if (session.turn) {
    elements.turnSlot.textContent = String(session.turn.slot).padStart(2, "0");
  }
}

function renderDebrief() {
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
  session = null;
  elements.play.hidden = true;
  elements.setup.hidden = false;
  elements.startButton.disabled = false;
  hideError(elements.setupError);
  window.scrollTo({ top: 0, behavior: "smooth" });
});
elements.forecastForm.addEventListener("submit", submitForecast);
elements.championDetailClose.addEventListener("click", closeChampionDetails);
elements.championDrawer.addEventListener("click", (event) => {
  if (event.target === elements.championDrawer) closeChampionDetails();
});
document.addEventListener("keydown", handleDrawerKeydown);

loadGames();
loadProfile();
loadChampions();