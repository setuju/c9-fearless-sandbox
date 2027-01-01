import { countRate, countText } from "/intel-format.mjs";
import { draftPressureTakeaway, sideGapTakeaway } from "/intel-coach.mjs";
import { enhanceSliders } from "./slider.js";

const els = {
  status: document.querySelector("#intel-status"),
  error: document.querySelector("#intel-error"),
  coverage: document.querySelector("#intel-coverage"),
  teamSelect: document.querySelector("#intel-team-select"),
  teamContent: document.querySelector("#intel-team-content"),
  playerSelect: document.querySelector("#intel-player-select"),
  playerContent: document.querySelector("#intel-player-content"),
  gaps: document.querySelector("#intel-gaps"),
  telemetry: document.querySelector("#intel-telemetry"),
};

const tabButtons = [...document.querySelectorAll("[data-intel-tab]")];
const tabPanels = {
  team: document.querySelector("#intel-panel-team"),
  player: document.querySelector("#intel-panel-player"),
  overview: document.querySelector("#intel-panel-overview"),
};

const SVG_NS = "http://www.w3.org/2000/svg";
const TREND_MIN = 3;
let knownTeams = [];

function showIntelTab(requested) {
  const names = Object.keys(tabPanels);
  const active = names.includes(requested) ? requested : "team";
  for (const button of tabButtons) {
    const selected = button.dataset.intelTab === active;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  for (const name of names) tabPanels[name].hidden = name !== active;
}

for (const button of tabButtons) {
  button.addEventListener("click", () => {
    history.replaceState(null, "", `#${button.dataset.intelTab}`);
    showIntelTab(button.dataset.intelTab);
  });
}
window.addEventListener("hashchange", () => showIntelTab(window.location.hash.slice(1)));
showIntelTab(window.location.hash.slice(1));

function takeawayNode(result) {
  const wrap = el("div", null, "intel-takeaway");
  wrap.append(el("p", result.text, "intel-takeaway-text"));
  const meta = el("p", null, "intel-takeaway-meta");
  meta.append(
    el("span", `n = ${result.sample}`, "intel-badge"),
    el("span", `confidence ${result.confidence}`, `intel-badge intel-badge-${result.confidence.toLowerCase()}`),
  );
  if (result.label) meta.append(el("span", result.label, `dikw-badge dikw-${result.label.toLowerCase()}`));
  wrap.append(meta);
  return wrap;
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function frame(title) {
  const [heading, ...labels] = title.split(" · ");
  const wrap = el("article", null, "panel intel-card");
  const head = el("h3", heading);
  for (const label of labels) head.append(" ", el("span", label, `dikw-badge dikw-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`));
  wrap.append(head);
  return wrap;
}

function stagger(nodes) {
  nodes.forEach((node, index) => node.style.setProperty("--i", String(index)));
  return nodes;
}

function card(title, rows, extra = []) {
  const wrap = frame(title);
  const list = el("dl", null, "intel-dl");
  for (const [label, value] of rows) {
    const dd = el("dd", value instanceof Node ? null : value);
    if (value instanceof Node) dd.append(value);
    list.append(el("dt", label), dd);
  }
  wrap.append(list, ...extra);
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

function rateNode(block) {
  const wrap = el("div", null, "rate-node");
  if (!block || block.rate === null) {
    wrap.append(el("span", rateText(block), "rate-text"));
    return wrap;
  }
  wrap.append(el("span", `${block.wins}/${block.total} = ${pct(block.rate)} · ${block.confidence}`, "rate-text"));
  if (block.wilson95) {
    const { lower, upper } = block.wilson95;
    const range = el("div", null, "wilson-range");
    range.setAttribute("role", "img");
    range.setAttribute("aria-label", `Wilson 95% interval ${pct(lower)} to ${pct(upper)}, point estimate ${pct(block.rate)}`);
    const band = el("span", null, "wilson-band");
    band.style.left = `${lower * 100}%`;
    band.style.width = `${(upper - lower) * 100}%`;
    const point = el("span", null, "wilson-point");
    point.style.left = `${block.rate * 100}%`;
    const track = el("span", null, "wilson-track");
    track.append(band, point);
    range.append(track, el("span", `95% CI ${pct(lower)}–${pct(upper)}`, "wilson-caption"));
    wrap.append(range);
  }
  return wrap;
}

function initials(label) {
  const words = String(label).replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/);
  const letters = words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] || "").slice(0, 2);
  return (letters || "?").toUpperCase();
}

function barList(rows, total) {
  if (rows.length === 0) return el("p", "Insufficient data", "intel-note");
  const list = el("ul", null, "bar-list");
  for (const row of rows) {
    const item = el("li", null, "bar-row");
    const badge = el("span", initials(row.label), "champ-badge");
    badge.setAttribute("aria-hidden", "true");
    const track = el("span", null, "bar-track");
    const fill = el("span", null, "bar-fill");
    fill.style.width = `${total > 0 ? Math.min(100, (row.value / total) * 100) : 0}%`;
    track.append(fill);
    item.append(badge, el("span", row.label, "bar-label"), track, el("span", countRate(row.value, total), "bar-count"));
    list.append(item);
  }
  return list;
}

function renderCoverage(data) {
  const games = data.telemetry.games;
  const feeds = data.telemetry.feeds;
  const sources = data.telemetry.sources;
  const cards = [
    card("Source feeds · MEASURED", [
      ["Feeds loaded", `${feeds.loaded} (${sources.zstFiles} compressed, ${sources.plainFiles} plain)`],
      ["Decode errors", countText(sources.decodeErrors)],
      ["JSON parse errors", countText(data.telemetry.jsonParseErrors)],
      ["Duplicate game IDs skipped", countText(feeds.duplicateGameIds)],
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
  markSliderItems(els.coverage);
}

function renderTelemetry(data) {
  const tiles = [
    ["Finished games", data.telemetry.games.validFinishedSessionValid, "MEASURED"],
    ["Teams", data.teams.length, "MEASURED"],
    ["Players", data.players.length, "MEASURED"],
    ["Champions", data.champions.length, "MEASURED"],
    ["Decode errors", countText(data.telemetry.sources.decodeErrors), "MEASURED"],
    ["JSON parse errors", countText(data.telemetry.jsonParseErrors), "MEASURED"],
  ];
  els.telemetry.replaceChildren(...stagger(tiles.map(([label, value, tag]) => {
    const tile = frame(`${label} · ${tag}`);
    tile.classList.add("telemetry-tile");
    tile.append(el("p", String(value), "telemetry-value"));
    return tile;
  })));
  markSliderItems(els.telemetry);
}

function markSliderItems(container) {
  for (const child of container?.children ?? []) child.setAttribute("data-slider-item", "");
}

function teamNameOf(id) {
  return knownTeams.find((item) => item.id === id)?.name ?? `Team ${id}`;
}

function trendStrip(games) {
  const wrap = frame("Per-game trend · MEASURED");
  if (games.length < TREND_MIN) {
    wrap.append(el("p", `Insufficient data (${games.length} game${games.length === 1 ? "" : "s"}; minimum 3)`, "intel-note"));
    return wrap;
  }
  const wins = games.filter((game) => game.won).length;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${games.length * 14} 40`);
  svg.setAttribute("class", "trend-strip");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${games.length} games in start-time order: ${wins} wins, ${games.length - wins} losses`);
  games.forEach((game, index) => {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(index * 14));
    rect.setAttribute("y", game.won ? "4" : "22");
    rect.setAttribute("width", "10");
    rect.setAttribute("height", "14");
    rect.setAttribute("class", game.won ? "trend-win" : "trend-loss");
    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = `${game.won ? "Win" : "Loss"} · ${game.side ?? "side unknown"} · ${game.kills} kills / ${game.deaths} deaths · ${game.durationMinutes ?? "duration unknown"} min`;
    rect.append(title);
    svg.append(rect);
  });
  wrap.append(svg);
  wrap.append(el("p", `${wins} of ${games.length} games with event feed were wins. Bars run in start-time order; hover a bar for its kills and deaths.`, "intel-note"));
  return wrap;
}

function seriesCard(team) {
  const rows = team.seriesTrend.slice(-8).map((series) => [
    `${series.startedAt ? series.startedAt.slice(0, 10) : "date unknown"} · ${series.event}`,
    `${series.won ? "Won" : "Lost"} ${series.score[0]}–${series.score[1]} vs ${teamNameOf(series.opponentId)}`,
  ]);
  if (rows.length === 0) rows.push(["Series", "Insufficient data"]);
  return card("Series trend · MEASURED", rows);
}

function itemCard(items) {
  const top = items.topItems.slice(0, 6);
  const suppressed = top.some((row) => row.gameShare === null);
  const rows = [
    ["Games with event feed", countText(items.gamesWithFeed)],
    ["Distinct items bought", countText(items.distinctItems)],
  ];
  const extra = [barList(top.map((row) => ({ label: `${row.item} (${row.purchases} buys)`, value: row.gamesWithItem })), items.gamesWithFeed)];
  if (suppressed) extra.push(el("p", "Shares suppressed below 3 feed games; counts shown.", "intel-note"));
  return card("Item intel · DERIVED", rows, extra);
}

function aliasCard(team) {
  const siblings = knownTeams.filter((item) => item.id !== team.id && (item.name.startsWith(team.name) || team.name.startsWith(item.name)));
  if (siblings.length === 0) return null;
  return card("Alias provenance · MEASURED", [
    ["Shown as a separate GRID entity", `${team.name} (${team.id})`],
    ...siblings.map((item) => ["Not merged with", `${item.name} (${item.id})`]),
  ]);
}

function renderTeam(team) {
  const cards = [
    card("Record · DERIVED", [
      ["Games", rateNode(team.record.games)],
      ["Series", rateNode(team.record.series)],
      ["Blue side", rateNode(team.record.bySide.blue)],
      ["Red side", rateNode(team.record.bySide.red)],
      ["Coverage (games with event feed)", `${team.coverage.gamesWithFeed} of ${team.coverage.gamesFinished} (${pct(team.coverage.coveragePct)}) · confidence ${team.coverage.confidence}`],
    ], [takeawayNode(sideGapTakeaway(team.record))]),
    card("Alias history · MEASURED", [
      ["Names", team.aliases.map((alias) => alias.name).join(" → ") || team.name],
      ["Canonical", team.name],
    ]),
    card("Series resilience · DERIVED", [
      ["After losing Game 1", rateNode(team.resilience.lostGame1Series)],
      ["After winning Game 1", rateNode(team.resilience.wonGame1Series)],
    ]),
    card("Tempo · DERIVED", [
      ["Average duration", team.tempo.avgDurationMinutes === null ? "Insufficient data" : `${team.tempo.avgDurationMinutes} min`],
      ["Kills per game", team.tempo.killsPerGame === null ? "Insufficient data" : String(team.tempo.killsPerGame)],
      ["Deaths per game", team.tempo.deathsPerGame === null ? "Insufficient data" : String(team.tempo.deathsPerGame)],
      ["First tower", rateNode(team.tempo.firstTower)],
      ["First dragon", rateNode(team.tempo.firstDragon)],
      ["First baron", rateNode(team.tempo.firstBaron)],
      ["Kills by phase (early / mid / late)", ["early", "mid", "late"].map((p) => `${team.tempo.phases[p].kills}`).join(" / ")],
    ]),
    card("Most killed by champion · DERIVED", [
      ["Deaths attributed", `${team.deathAttribution.deaths} (unattributed ${team.deathAttribution.unattributedDeaths})`],
    ], [barList(team.deathAttribution.killedBy.slice(0, 6).map((row) => ({ label: row.champion, value: row.deaths })), team.deathAttribution.deaths)]),
    card("Draft · MEASURED / HEURISTIC", [
      ["Top picks", team.draft.topPicks.slice(0, 6).map((row) => `${row.champion} ×${row.picks}`).join(", ") || "Insufficient data"],
      ["Top bans", team.draft.topBans.slice(0, 6).map((row) => `${row.champion} ×${row.bans}`).join(", ") || "Insufficient data"],
      ["Ban pressure against (HEURISTIC)", team.draft.banPressureAgainst.slice(0, 5).map((row) => `${row.champion} in ${row.games}`).join(", ") || "Insufficient data"],
    ], [takeawayNode(draftPressureTakeaway(team.draft))]),
    trendStrip(team.trend.games),
    seriesCard(team),
  ];
  if (team.policy.length > 0) {
    const notes = el("article", null, "panel intel-card");
    notes.append(el("h3", "Coaching policy notes · ADVISORY"));
    for (const note of team.policy) {
      notes.append(el("p", `${note.statement} Caveat: ${note.caveat}`));
    }
    cards.push(notes);
  }
  const alias = aliasCard(team);
  if (alias) cards.push(alias);
  els.teamContent.replaceChildren(...stagger(cards));
  markSliderItems(els.teamContent);
  enhanceSliders(els.teamContent);
}

function renderPlayer(player) {
  const cards = [
    card("Record · DERIVED", [
      ["Games", rateNode(player.games)],
      ["Teams", player.teams.join(", ")],
      ["Signature pool", player.signature.join(", ") || "Insufficient data (needs 2+ games per champion)"],
      ["Flex count (2+ games on a champion)", String(player.flexCount)],
    ], [
      barList(player.pool.slice(0, 8).map((row) => ({ label: row.champion, value: row.total })), player.games.total),
      el("p", "Bars: games on each champion, out of the player's games.", "intel-note"),
    ]),
    card("Gameplay · DERIVED", [
      ["Kills per game", player.combat.killsPerGame === null ? "Insufficient data" : String(player.combat.killsPerGame)],
      ["Deaths per game", player.combat.deathsPerGame === null ? "Insufficient data" : String(player.combat.deathsPerGame)],
      ["Objective participation per game", player.combat.objectiveParticipationPerGame === null ? "Insufficient data" : String(player.combat.objectiveParticipationPerGame)],
      ["Coverage (games with event feed)", `${player.coverage.gamesWithFeed} of ${player.games.total} (${pct(player.coverage.coveragePct)}) · confidence ${player.coverage.confidence}`],
    ]),
    card("Death attribution · DERIVED", [
      ["Deaths", String(player.deathAttribution.deaths)],
    ], [barList(player.deathAttribution.killedBy.map((row) => ({ label: row.champion, value: row.deaths })), player.deathAttribution.deaths)]),
    card("Draft exposure · HEURISTIC", [
      ["Games with signature champion banned by opponent", countRate(player.draftExposure.gamesWithSignatureBanned, player.draftExposure.gamesWithFeed)],
    ]),
    itemCard(player.items),
  ];
  els.playerContent.replaceChildren(...stagger(cards));
  markSliderItems(els.playerContent);
  enhanceSliders(els.playerContent);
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
  knownTeams = data.teams;
  renderCoverage(data);
  renderTelemetry(data);
  enhanceSliders();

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
