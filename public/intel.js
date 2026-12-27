const els = {
  status: document.querySelector("#intel-status"),
  error: document.querySelector("#intel-error"),
  coverage: document.querySelector("#intel-coverage"),
  teamSelect: document.querySelector("#intel-team-select"),
  teamContent: document.querySelector("#intel-team-content"),
  playerSelect: document.querySelector("#intel-player-select"),
  playerContent: document.querySelector("#intel-player-content"),
  gaps: document.querySelector("#intel-gaps"),
};

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function card(title, rows) {
  const wrap = el("article", null, "panel intel-card");
  wrap.append(el("h3", title));
  const list = el("dl", null, "intel-dl");
  for (const [label, value] of rows) {
    list.append(el("dt", label), el("dd", value));
  }
  wrap.append(list);
  return wrap;
}

function pct(value) {
  return value === null || value === undefined ? null : `${(value * 100).toFixed(1)}%`;
}

function rateText(block, label = "") {
  if (!block || block.rate === null) {
    return `Insufficient data (${block ? block.total : 0} game${block && block.total === 1 ? "" : "s"}; minimum 3)`;
  }
  const interval = block.wilson95 ? ` · Wilson 95% ${pct(block.wilson95.lower)}–${pct(block.wilson95.upper)}` : "";
  return `${label}${block.wins}/${block.total} = ${pct(block.rate)}${interval} · confidence ${block.confidence}`;
}

function countRate(count, denominator) {
  if (denominator === null || denominator === undefined || denominator === 0) return "Insufficient data";
  return `${count} of ${denominator} (${pct(count / denominator)})`;
}

function renderCoverage(data) {
  const games = data.telemetry.games;
  const feeds = data.telemetry.feeds;
  const sources = data.telemetry.sources;
  const cards = [
    card("Source feeds · MEASURED", [
      ["Feeds loaded", `${feeds.loaded} (${sources.zstFiles} compressed, ${sources.plainFiles} plain)`],
      ["Decode errors", String(sources.decodeErrors)],
      ["JSON parse errors", String(data.telemetry.jsonParseErrors)],
      ["Duplicate game IDs skipped", String(feeds.duplicateGameIds)],
    ]),
    card("Games · MEASURED", [
      ["lol rows in games.csv", String(games.lolRows)],
      ["Finished and session-valid", String(games.validFinishedSessionValid)],
      ["Excluded (unfinished or invalid)", String(games.excludedNotFinishedOrInvalid)],
      ["Finished games with event feed", countRate(games.finishedGamesWithFeed, games.validFinishedSessionValid)],
    ]),
    card("Cross-checks · MEASURED", [
      ["Feed winner agrees with games.csv", countRate(games.winnerAgreement, games.finishedGamesWithFeed)],
      ["Feed winner disagrees", String(games.winnerDisagreement)],
      ["Complete series", String(games.completeSeries)],
      ["Feed games without games.csv row", String(games.feedGamesWithoutGamesCsv)],
    ]),
  ];
  els.coverage.replaceChildren(...cards);
}

function renderTeam(team) {
  const cards = [
    card("Record · DERIVED", [
      ["Games", rateText(team.record.games)],
      ["Series", rateText(team.record.series)],
      ["Blue side", rateText(team.record.bySide.blue)],
      ["Red side", rateText(team.record.bySide.red)],
      ["Coverage (games with event feed)", `${team.coverage.gamesWithFeed} of ${team.coverage.gamesFinished} (${pct(team.coverage.coveragePct)}) · confidence ${team.coverage.confidence}`],
    ]),
    card("Alias history · MEASURED", [
      ["Names", team.aliases.map((alias) => alias.name).join(" → ") || team.name],
      ["Canonical", team.name],
    ]),
    card("Series resilience · DERIVED", [
      ["After losing Game 1", rateText(team.resilience.lostGame1Series)],
      ["After winning Game 1", rateText(team.resilience.wonGame1Series)],
    ]),
    card("Tempo · DERIVED", [
      ["Average duration", team.tempo.avgDurationMinutes === null ? "Insufficient data" : `${team.tempo.avgDurationMinutes} min`],
      ["Kills per game", team.tempo.killsPerGame === null ? "Insufficient data" : String(team.tempo.killsPerGame)],
      ["Deaths per game", team.tempo.deathsPerGame === null ? "Insufficient data" : String(team.tempo.deathsPerGame)],
      ["First tower", rateText(team.tempo.firstTower)],
      ["First dragon", rateText(team.tempo.firstDragon)],
      ["First baron", rateText(team.tempo.firstBaron)],
      ["Kills by phase (early / mid / late)", ["early", "mid", "late"].map((p) => `${team.tempo.phases[p].kills}`).join(" / ")],
    ]),
    card("Most killed by champion · DERIVED", [
      ["Deaths attributed", `${team.deathAttribution.deaths} (unattributed ${team.deathAttribution.unattributedDeaths})`],
      ...team.deathAttribution.killedBy.slice(0, 6).map((row) => [row.champion, countRate(row.deaths, team.deathAttribution.deaths)]),
    ]),
    card("Draft · MEASURED / HEURISTIC", [
      ["Top picks", team.draft.topPicks.slice(0, 6).map((row) => `${row.champion} ×${row.picks}`).join(", ") || "Insufficient data"],
      ["Top bans", team.draft.topBans.slice(0, 6).map((row) => `${row.champion} ×${row.bans}`).join(", ") || "Insufficient data"],
      ["Ban pressure against (HEURISTIC)", team.draft.banPressureAgainst.slice(0, 5).map((row) => `${row.champion} in ${row.games}`).join(", ") || "Insufficient data"],
    ]),
  ];
  if (team.policy.length > 0) {
    const notes = el("article", null, "panel intel-card");
    notes.append(el("h3", "Coaching policy notes · ADVISORY"));
    for (const note of team.policy) {
      notes.append(el("p", `${note.statement} Caveat: ${note.caveat}`));
    }
    cards.push(notes);
  }
  els.teamContent.replaceChildren(...cards);
}

function renderPlayer(player) {
  const pool = player.pool.slice(0, 8).map((row) => `${row.champion} ${row.wins}/${row.total}`).join(", ") || "Insufficient data";
  const cards = [
    card("Record · DERIVED", [
      ["Games", rateText(player.games)],
      ["Teams", player.teams.join(", ")],
      ["Signature pool", player.signature.join(", ") || "Insufficient data (needs 2+ games per champion)"],
      ["Flex count (2+ games on a champion)", String(player.flexCount)],
      ["Pool (wins/games)", pool],
    ]),
    card("Gameplay · DERIVED", [
      ["Kills per game", player.combat.killsPerGame === null ? "Insufficient data" : String(player.combat.killsPerGame)],
      ["Deaths per game", player.combat.deathsPerGame === null ? "Insufficient data" : String(player.combat.deathsPerGame)],
      ["Objective participation per game", player.combat.objectiveParticipationPerGame === null ? "Insufficient data" : String(player.combat.objectiveParticipationPerGame)],
      ["Coverage (games with event feed)", `${player.coverage.gamesWithFeed} of ${player.games.total} (${pct(player.coverage.coveragePct)}) · confidence ${player.coverage.confidence}`],
    ]),
    card("Death attribution · DERIVED", [
      ["Deaths", String(player.deathAttribution.deaths)],
      ...player.deathAttribution.killedBy.map((row) => [row.champion, countRate(row.deaths, player.deathAttribution.deaths)]),
    ]),
    card("Draft exposure · HEURISTIC", [
      ["Games with signature champion banned by opponent", countRate(player.draftExposure.gamesWithSignatureBanned, player.draftExposure.gamesWithFeed)],
    ]),
  ];
  els.playerContent.replaceChildren(...cards);
}

function fillSelect(select, items, placeholder) {
  select.replaceChildren(el("option", placeholder));
  select.firstChild.value = "";
  for (const item of items) {
    const option = el("option", item.label);
    option.value = item.value;
    select.append(option);
  }
}

async function main() {
  let data;
  try {
    const response = await fetch("/lol-intel.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Dataset request failed with status ${response.status}.`);
    data = await response.json();
  } catch (err) {
    els.status.hidden = true;
    els.error.hidden = false;
    els.error.textContent = `Could not load Intel data: ${err.message}`;
    return;
  }

  els.status.textContent = `Generated ${data.generatedAt} · schema ${data.schemaVersion} · ${data.telemetry.games.validFinishedSessionValid} finished session-valid games.`;
  renderCoverage(data);

  fillSelect(els.teamSelect, data.teams.map((team) => ({ value: team.id, label: `${team.name} (${team.coverage.gamesFinished} games)` })), "Choose a team");
  fillSelect(els.playerSelect, data.players.map((player) => ({ value: player.playerId, label: `${player.name} (${player.games.total} games)` })), "Choose a player");

  els.teamSelect.addEventListener("change", () => {
    const team = data.teams.find((item) => item.id === els.teamSelect.value);
    if (team) renderTeam(team);
    else els.teamContent.replaceChildren();
  });
  els.playerSelect.addEventListener("change", () => {
    const player = data.players.find((item) => item.playerId === els.playerSelect.value);
    if (player) renderPlayer(player);
    else els.playerContent.replaceChildren();
  });

  els.gaps.replaceChildren(...data.gaps.map((gap) => el("li", gap)));
}

main();
