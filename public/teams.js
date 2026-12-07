const elements = {
  comparison: document.querySelector("#team-comparison"),
  error: document.querySelector("#teams-error"),
  logic: document.querySelector("#winner-logic-content"),
  status: document.querySelector("#teams-status"),
};

const ROLE_ORDER = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function normalizeName(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function formatRate(rate) {
  const value = Number(rate);
  return Number.isFinite(value) ? `${Math.round(value * 100)}% / game` : "—";
}

function formatTime(seconds) {
  if (seconds === null || seconds === undefined || seconds === "") return "Not available";
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return "Not available";
  const minutes = Math.floor(value / 60);
  const remainder = Math.round(value % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function createChampionIcon(name, catalog) {
  const info = catalog.get(normalizeName(name));
  if (!info?.squareIconUrl) {
    return makeElement("span", "team-champion-icon champion-icon-placeholder", String(name || "?").trim().charAt(0).toLocaleUpperCase("en-US") || "?");
  }
  const image = makeElement("img", "team-champion-icon");
  image.src = info.squareIconUrl;
  image.alt = "";
  image.title = info.displayName ?? name;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    image.replaceWith(makeElement("span", "team-champion-icon champion-icon-placeholder", String(name || "?").trim().charAt(0).toLocaleUpperCase("en-US") || "?"));
  }, { once: true });
  return image;
}

function renderActionRows(entries, catalog) {
  const list = makeElement("ul", "team-action-list");
  if (!Array.isArray(entries) || entries.length === 0) {
    list.append(makeElement("li", "team-action-empty", "No mapped action observed"));
    return list;
  }
  for (const entry of entries) {
    const row = makeElement("li", "team-action-row");
    row.append(createChampionIcon(entry.champion, catalog));
    const name = makeElement("span", "team-action-name", entry.champion);
    const detail = makeElement("span", "team-action-count", `${entry.count} · ${formatRate(entry.ratePerGame)}`);
    row.append(name, detail);
    list.append(row);
  }
  return list;
}

function renderRoleGroups(title, values, catalog) {
  const section = makeElement("section", "team-role-group");
  section.append(makeElement("h3", "team-role-group-title", title));
  const grid = makeElement("div", "team-role-grid");
  for (const role of ROLE_ORDER) {
    const roleSection = makeElement("section", "team-role-section");
    roleSection.append(makeElement("h4", "team-role-label", role));
    roleSection.append(renderActionRows(values?.[role], catalog));
    grid.append(roleSection);
  }
  section.append(grid);
  return section;
}

function renderTempoMetric(title, metric) {
  const card = makeElement("div", "team-tempo-metric");
  const average = metric?.averageSeconds;
  card.append(
    makeElement("span", "team-tempo-label", title),
    makeElement("strong", "team-tempo-value", formatTime(average)),
    makeElement("span", "team-tempo-sample", `${Number(metric?.sampleSize) || 0} game samples`),
  );
  return card;
}

function renderTeamProfile(team, threshold, catalog) {
  const article = makeElement("article", "team-profile panel");
  article.append(makeElement("div", "team-profile-kicker", "EMPIRICAL PROFILE"));
  const heading = makeElement("div", "team-profile-heading");
  heading.append(
    makeElement("h2", "team-profile-name", team.name),
    makeElement("span", "team-series-count", `${Number(team.totalSeriesPlayed) || 0} series`),
  );
  article.append(heading);

  if ((Number(team.totalSeriesPlayed) || 0) < threshold) {
    const warning = makeElement("p", "team-sample-warning");
    warning.setAttribute("role", "status");
    warning.textContent = `Sample size too small — ${Number(team.totalSeriesPlayed) || 0} completed series; treat patterns as provisional.`;
    article.append(warning);
  }

  const stats = makeElement("div", "team-profile-stats");
  stats.append(
    makeElement("div", "team-profile-stat", `${Number(team.eligibleGames) || 0} eligible games`),
    makeElement("div", "team-profile-stat", `${Number(team.tempoFingerprint?.firstVoidgrub?.sampleSize) || 0} Voidgrub timing samples`),
  );
  article.append(stats);

  const tempo = makeElement("section", "team-tempo-section");
  tempo.append(makeElement("h3", "team-role-group-title", "Tempo fingerprint · average first recorded slay"));
  const tempoGrid = makeElement("div", "team-tempo-grid");
  tempoGrid.append(
    renderTempoMetric("First Voidgrub", team.tempoFingerprint?.firstVoidgrub),
    renderTempoMetric("First Dragon", team.tempoFingerprint?.firstDragon),
  );
  tempo.append(tempoGrid);
  article.append(
    tempo,
    renderRoleGroups("Top picks by curated role tag", team.topPicksByRole, catalog),
    renderRoleGroups("Top bans by champion role tag", team.topBansByRole, catalog),
  );
  return article;
}

function renderWinnerLogic(team, catalog) {
  const article = makeElement("article", "winner-logic-card");
  article.append(makeElement("h3", "winner-logic-team", team.name));
  const repeatedPick = ROLE_ORDER.flatMap((role) => (team.topPicksByRole?.[role] ?? []).map((pick) => ({ ...pick, role })))
    .sort((left, right) => Number(right.count) - Number(left.count))[0];
  article.append(makeElement("p", "winner-logic-evidence", repeatedPick
    ? `Observed draft signature: ${repeatedPick.champion} is the most repeated mapped pick (${repeatedPick.count} actions, ${repeatedPick.role} tag).`
    : "Observed draft signature: no mapped picks are available in this sample."));
  const dragon = team.tempoFingerprint?.firstDragon;
  article.append(makeElement("p", "winner-logic-evidence", Number(dragon?.sampleSize) > 0
    ? `Measured tempo: first recorded Dragon slays averaged ${formatTime(dragon.averageSeconds)} across ${dragon.sampleSize} team-game samples.`
    : "Measured tempo: there are not enough recorded first-Dragon timings to summarize."));
  const icon = repeatedPick ? createChampionIcon(repeatedPick.champion, catalog) : null;
  if (icon) article.prepend(icon);
  article.append(makeElement("p", "winner-logic-interpretation", "Scouting prompt: review how draft priorities and objective setup align in the replay; these aggregates do not prove a winning cause."));
  return article;
}

async function request(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`);
  return payload;
}

async function loadTeamProfiles() {
  try {
    const [index, catalogPayload] = await Promise.all([
      request("/api/teams"),
      request("/api/champions").catch(() => ({ champions: {} })),
    ]);
    const catalog = new Map();
    for (const champion of Object.values(catalogPayload.champions ?? {})) {
      catalog.set(normalizeName(champion.displayName), champion);
      catalog.set(normalizeName(champion.ddragonKey), champion);
    }
    if (!Array.isArray(index.teams) || index.teams.length !== 2) throw new Error("Team aggregate data is incomplete.");
    const threshold = Number(index.minimumSeriesForInterpretation) || 5;
    elements.comparison.replaceChildren(...index.teams.map((team) => renderTeamProfile(team, threshold, catalog)));
    elements.logic.replaceChildren(...index.teams.map((team) => renderWinnerLogic(team, catalog)));
    elements.status.textContent = `Loaded ${index.teams.length} profiles · ${index.source?.label ?? "aggregate data"}.`;
  } catch (error) {
    elements.status.textContent = "Team profiles could not be loaded.";
    elements.error.textContent = error.message || "Request failed.";
    elements.error.hidden = false;
  }
}

loadTeamProfiles();