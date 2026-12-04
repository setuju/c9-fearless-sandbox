const elements = {
  setup: document.querySelector("#setup-view"),
  play: document.querySelector("#play-view"),
  gameSelect: document.querySelector("#game-select"),
  sideSelect: document.querySelector("#side-select"),
  gameCount: document.querySelector("#game-count"),
  startButton: document.querySelector("#start-button"),
  newRunButton: document.querySelector("#new-run-button"),
  setupError: document.querySelector("#setup-error"),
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
};

let games = [];
let session = null;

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

async function startRun() {
  elements.startButton.disabled = true;
  hideError(elements.setupError);
  try {
    session = await request("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        gameNumber: Number(elements.gameSelect.value),
        coachSide: Number(elements.sideSelect.value),
      }),
    });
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

  elements.decisionFormWrap.hidden = session.finished;
  elements.finishedMessage.hidden = !session.finished;
  if (session.turn) {
    elements.turnSlot.textContent = String(session.turn.slot).padStart(2, "0");
  }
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
    name.textContent = event.character;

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

loadGames();