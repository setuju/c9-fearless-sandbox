const elements = {
  gameSelect: document.querySelector("#scenario-game-select"),
  gameCount: document.querySelector("#scenario-game-count"),
  enterButton: document.querySelector("#enter-scenario"),
  error: document.querySelector("#scenario-error"),
};

function showScenarioError(message) {
  elements.error.textContent = message;
  elements.error.hidden = false;
}

function updateEnterButton() {
  elements.enterButton.disabled = !/^game_[1-9]\d*$/.test(elements.gameSelect.value);
}

async function loadScenarioGames() {
  elements.gameSelect.disabled = true;
  elements.enterButton.disabled = true;
  elements.error.hidden = true;
  try {
    const response = await fetch("/api/games");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Recorded games are unavailable.");
    const games = Array.isArray(data.games) ? data.games : [];
    elements.gameSelect.replaceChildren(...games.map((game) => {
      const option = document.createElement("option");
      option.value = `game_${game.number}`;
      option.textContent = `Game ${game.number} · ${game.actionCount} recorded actions`;
      return option;
    }));
    elements.gameSelect.disabled = games.length === 0;
    elements.gameCount.textContent = `${games.length} recorded game${games.length === 1 ? "" : "s"}`;
    if (!games.length) {
      showScenarioError("No recorded games are available right now.");
      return;
    }
    updateEnterButton();
  } catch (error) {
    elements.gameCount.textContent = "Data unavailable";
    showScenarioError(error.message || "Recorded games are unavailable.");
  }
}

elements.gameSelect.addEventListener("change", updateEnterButton);
elements.enterButton.addEventListener("click", () => {
  const scenario = elements.gameSelect.value;
  if (!/^game_[1-9]\d*$/.test(scenario)) return;
  window.location.assign(`/simulator?scenario=${encodeURIComponent(scenario)}`);
});

loadScenarioGames();