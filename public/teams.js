import { formatWilsonRate, wilsonInterval } from "./wilson.mjs";
import { enhanceSliders } from "./slider.js";

const elements = typeof document === "undefined" ? {} : {
  comparison: document.querySelector("#team-comparison"),
  error: document.querySelector("#teams-error"),
  logic: document.querySelector("#winner-logic-content"),
  status: document.querySelector("#teams-status"),
  vulnerability: document.querySelector("#series-vulnerability-alerts"),
  opponent: document.querySelector("#series-opponent"),
  exclusions: document.querySelector("#series-vulnerability-exclusions"),
  kpis: document.querySelector("#teams-kpis"),
};

const ROLE_ORDER = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];
const MINIMUM_COMFORT_GAMES = 2;
const MAX_COMFORT_POOL_FOR_ALERT = 3;
let teamProfiles = [];
let briefingContext = { threshold: 5, sourceLabel: "aggregate data" };
const exclusionsByTeam = new Map();

export function wilsonLowerBound(wins, total, z = 1.96) {
  return wilsonInterval(wins, total, z)?.lower ?? null;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function normalizeName(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

export function calculateComfortDeficits(team, excludedChampions = []) {
  if ((Number(team?.eligibleGames) || 0) < MINIMUM_COMFORT_GAMES) return [];
  const excluded = new Set((excludedChampions instanceof Set || Array.isArray(excludedChampions)
    ? [...excludedChampions]
    : []).map(normalizeName).filter(Boolean));

  return ROLE_ORDER.flatMap((role) => {
    const seen = new Set();
    const comfortPool = (Array.isArray(team?.picksByRole?.[role]) ? team.picksByRole[role] : [])
      .filter((pick) => Number(pick?.comfortScore) >= 65 && String(pick?.champion ?? "").trim())
      .filter((pick) => {
        const key = normalizeName(pick.champion);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    if (!comfortPool.length) return [];

    const champions = comfortPool
      .map((pick) => String(pick.champion).trim())
      .filter((champion) => !excluded.has(normalizeName(champion)));
    return champions.length <= MAX_COMFORT_POOL_FOR_ALERT
      ? [{ role, remaining: champions.length, champions }]
      : [];
  });
}

function formatRate(rate) {
  const value = Number(rate);
  return Number.isFinite(value) ? `${Math.round(value * 100)}% / game` : "—";
}

function appendWinRate(parent, wins, total, label) {
  const sampleSize = Number(total) || 0;
  const summary = makeElement("span", "team-action-win-rate", `${label}: ${formatWilsonRate(wins, total)}`);
  if (sampleSize < 5) summary.append(makeElement("span", "team-small-sample-badge", "Small Sample"));
  parent.append(summary);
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
    appendWinRate(row, entry.wins, entry.sampleSize, "Team win rate");
    list.append(row);
  }
  return list;
}

function renderRoleGroups(values, catalog) {
  const grid = makeElement("div", "team-role-grid");
  for (const role of ROLE_ORDER) {
    const roleSection = makeElement("section", "team-role-section");
    roleSection.append(makeElement("h4", "team-role-label", role));
    roleSection.append(renderActionRows(values?.[role], catalog));
    grid.append(roleSection);
  }
  return grid;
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

export function renderTeamProfile(team, threshold, catalog) {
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
  const record = makeElement("div", "team-profile-stat team-profile-win-rate");
  appendWinRate(record, team.record?.wins, team.record?.total, "Verified team record");
  stats.append(record);
  article.append(stats);

  article.append(
    renderDisclosure("team-disclosure-tempo", "Tempo fingerprint · average first recorded slay", tempoPreview(team.tempoFingerprint), renderTempoBody(team.tempoFingerprint)),
    renderDisclosure("team-disclosure-picks", "Top picks by curated role tag", listPreview(topEntries(team.topPicksByRole, 3), "No mapped picks in this sample"), renderRoleGroups(team.topPicksByRole, catalog)),
    renderDisclosure("team-disclosure-bans", "Top bans by champion role tag", listPreview(topEntries(team.topBansByRole, 3), "No mapped bans in this sample"), renderRoleGroups(team.topBansByRole, catalog)),
    renderDisclosure("team-disclosure-players", "Player Win Rates · active roster", playerPreview(team.playerRecords), renderPlayerRates(team.playerRecords)),
  );
  return article;
}

function renderDisclosure(className, title, preview, body) {
  const details = makeElement("details", `team-disclosure ${className}`);
  const summary = makeElement("summary", "team-disclosure-summary");
  summary.append(makeElement("span", "team-disclosure-title", title), makeElement("span", "team-disclosure-preview", preview));
  const content = makeElement("div", "team-disclosure-body");
  content.append(body);
  details.append(summary, content);
  return details;
}

function topEntries(byRole, limit) {
  return ROLE_ORDER.flatMap((role) => (Array.isArray(byRole?.[role]) ? byRole[role] : []).map((entry) => ({ ...entry, role })))
    .sort((left, right) => Number(right.count) - Number(left.count))
    .slice(0, limit);
}

function listPreview(entries, emptyText) {
  return entries.length ? entries.map((entry) => `${entry.champion} ×${entry.count}`).join(" · ") : emptyText;
}

function playerPreview(playerRecords) {
  const count = Array.isArray(playerRecords) ? playerRecords.length : 0;
  return count ? `${count} active-roster ${count === 1 ? "player" : "players"} with outcome data` : "No active-roster outcome data";
}

function tempoPreview(fingerprint) {
  return `Voidgrub ${formatTime(fingerprint?.firstVoidgrub?.averageSeconds)} · Dragon ${formatTime(fingerprint?.firstDragon?.averageSeconds)}`;
}

function renderTempoBody(fingerprint) {
  const grid = makeElement("div", "team-tempo-grid");
  grid.append(
    renderTempoMetric("First Voidgrub", fingerprint?.firstVoidgrub),
    renderTempoMetric("First Dragon", fingerprint?.firstDragon),
  );
  return grid;
}

function renderPlayerRates(playerRecords) {
  const list = makeElement("ul", "team-action-list team-player-rate-list");
  if (!Array.isArray(playerRecords) || !playerRecords.length) {
    list.append(makeElement("li", "team-action-empty", "No active-roster outcome data is available."));
    return list;
  }
  for (const player of playerRecords) {
    const row = makeElement("li", "team-player-rate-row");
    const roles = Array.isArray(player.roles) && player.roles.length ? ` · ${player.roles.join(" / ")}` : " · role unavailable";
    row.append(makeElement("strong", "team-player-name", `${player.name}${roles}`));
    appendWinRate(row, player.wins, player.sampleSize, "Player team-game record");
    const banContexts = Object.entries(player.teamBanContextByRole ?? {})
      .flatMap(([role, bans]) => (Array.isArray(bans) ? bans : []).map((ban) => ({ role, ban })));
    if (banContexts.length) row.append(renderBanContext(banContexts));
    list.append(row);
  }
  return list;
}

function renderBanContext(contexts) {
  const details = makeElement("details", "team-ban-context");
  details.append(makeElement("summary", "team-ban-context-summary", `Team-ban context · ${contexts.length} ${contexts.length === 1 ? "row" : "rows"}`));
  const list = makeElement("ul", "team-ban-context-list");
  for (const { role, ban } of contexts) {
    const item = makeElement("li", "team-ban-context-row");
    item.append(makeElement("span", "team-action-name", `${role} ${ban.champion}`));
    appendWinRate(item, ban.teamWins, ban.sampleSize, "Team win rate while player active");
    list.append(item);
  }
  details.append(list);
  return details;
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

function renderComfortExclusions(team, excluded) {
  const championsByName = new Map();
  for (const role of ROLE_ORDER) {
    for (const pick of team.picksByRole?.[role] ?? []) {
      if (Number(pick?.comfortScore) < 65 || !String(pick?.champion ?? "").trim()) continue;
      const key = normalizeName(pick.champion);
      const entry = championsByName.get(key) ?? { champion: String(pick.champion).trim(), roles: [] };
      entry.roles.push(role);
      championsByName.set(key, entry);
    }
  }

  const controls = [...championsByName.entries()].map(([key, entry]) => {
    const label = makeElement("label", "vulnerability-exclusion");
    const checkbox = makeElement("input");
    checkbox.type = "checkbox";
    checkbox.value = entry.champion;
    checkbox.checked = excluded.has(key);
    checkbox.setAttribute("aria-label", `Mark ${entry.champion} unavailable in ${entry.roles.join(", ")}`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) excluded.add(key);
      else excluded.delete(key);
      exclusionsByTeam.set(normalizeName(team.name), excluded);
      renderComfortAlerts(team, excluded);
      renderBriefingKpis(team, excluded);
    });
    label.append(checkbox, makeElement("span", "vulnerability-exclusion-name", entry.champion));
    label.append(makeElement("span", "vulnerability-exclusion-roles", entry.roles.join(" · ")));
    return label;
  });
  elements.exclusions.replaceChildren(...(controls.length
    ? controls
    : [makeElement("p", "vulnerability-exclusion-empty", "No mapped comfort picks are available to mark.")]));
}

export function renderComfortAlerts(team, excluded, container = elements.vulnerability) {
  const deficits = calculateComfortDeficits(team, excluded);
  if (deficits.length) {
    container.replaceChildren(...deficits.map(({ role }) => {
      const badge = makeElement("p", "comfort-deficit-alert", `Comfort Deficit in ${role}: Opponent forced onto tier-2 picks.`);
      badge.setAttribute("role", "alert");
      return badge;
    }));
    return;
  }

  const message = (Number(team.eligibleGames) || 0) < MINIMUM_COMFORT_GAMES
    ? `Not enough eligible GRID games for a comfort estimate; at least ${MINIMUM_COMFORT_GAMES} are required.`
    : Object.values(team.picksByRole ?? {}).every((picks) => !Array.isArray(picks) || picks.length === 0)
      ? "No mapped historical champion picks are available; the pool cannot be estimated."
      : "No alert threshold reached for roles with mapped comfort-pick history. Unmapped or unobserved pools are not treated as empty.";
  container.replaceChildren(makeElement("p", "vulnerability-no-alert", message));
}

export function buildBriefingKpis(team, { threshold = 5, sourceLabel = "aggregate data", excluded = new Set() } = {}) {
  if (!team) return [];
  const series = Number(team.totalSeriesPlayed) || 0;
  const eligible = Number(team.eligibleGames) || 0;
  const recordTotal = Number(team.record?.total) || 0;
  const topPick = topEntries(team.topPicksByRole, 1)[0];
  const topBan = topEntries(team.topBansByRole, 1)[0];
  const threat = calculateComfortDeficits(team, excluded)
    .sort((left, right) => left.remaining - right.remaining || ROLE_ORDER.indexOf(left.role) - ROLE_ORDER.indexOf(right.role))[0];
  const provisional = series < threshold;
  return [
    {
      label: "Team identity",
      value: team.name,
      detail: `${series} series · ${eligible} eligible ${eligible === 1 ? "game" : "games"}`,
      tone: "is-neutral",
    },
    {
      label: "Win / draft posture",
      value: recordTotal ? formatWilsonRate(team.record.wins, team.record.total) : "Win rate unavailable",
      detail: topPick || topBan
        ? [topPick && `Top pick ${topPick.champion} ×${topPick.count}`, topBan && `top ban ${topBan.champion} ×${topBan.count}`].filter(Boolean).join(" · ")
        : "No mapped draft actions in this sample",
      tone: "is-neutral",
    },
    {
      label: "Top threat",
      value: threat ? `Comfort deficit · ${threat.role}` : "No comfort deficit",
      detail: threat
        ? (threat.remaining === 0 ? "All comfort picks marked unavailable" : `${threat.remaining} comfort ${threat.remaining === 1 ? "pick" : "picks"} left: ${threat.champions.join(", ")}`)
        : (eligible < MINIMUM_COMFORT_GAMES ? "Not enough eligible games for a comfort estimate" : "No role has 3 or fewer comfort picks left"),
      tone: threat ? "is-alert" : "is-neutral",
    },
    {
      label: "Data status",
      value: provisional ? "Provisional sample" : "Threshold met",
      detail: `${series} of ${threshold} series · ${sourceLabel}`,
      tone: provisional ? "is-caution" : "is-neutral",
    },
  ];
}

function renderBriefingKpis(team, excluded) {
  if (!elements.kpis) return;
  elements.kpis.replaceChildren(...buildBriefingKpis(team, { ...briefingContext, excluded }).map((card) => {
    const article = makeElement("article", `teams-kpi-card ${card.tone}`);
    article.append(
      makeElement("p", "teams-kpi-label", card.label),
      makeElement("p", "teams-kpi-value", card.value),
      makeElement("p", "teams-kpi-detail", card.detail),
    );
    return article;
  }));
  markSliderItems(elements.kpis);
  enhanceSliders(elements.kpis);
}

function markSliderItems(container) {
  for (const child of container?.children ?? []) child.setAttribute("data-slider-item", "");
}

function renderSelectedOpponent() {
  const team = teamProfiles.find((profile) => profile.name === elements.opponent.value);
  if (!team) {
    elements.exclusions.replaceChildren();
    elements.vulnerability.textContent = "Choose a team profile to inspect its historical comfort pool.";
    renderBriefingKpis(null, new Set());
    return;
  }
  const excluded = exclusionsByTeam.get(normalizeName(team.name)) ?? new Set();
  renderComfortExclusions(team, excluded);
  renderComfortAlerts(team, excluded);
  renderBriefingKpis(team, excluded);
}

function renderOpponentSelector(teams) {
  teamProfiles = teams;
  elements.opponent.replaceChildren(...teams.map((team) => {
    const option = makeElement("option", "", team.name);
    option.value = team.name;
    return option;
  }));
  elements.opponent.value = teams[0]?.name ?? "";
  elements.opponent.addEventListener("change", renderSelectedOpponent);
  renderSelectedOpponent();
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
    markSliderItems(elements.comparison);
    markSliderItems(elements.logic);
    enhanceSliders();
    briefingContext = { threshold, sourceLabel: index.source?.label ?? "aggregate data" };
    renderOpponentSelector(index.teams);
    elements.status.textContent = `Loaded ${index.teams.length} profiles · ${index.source?.label ?? "aggregate data"}.`;
  } catch (error) {
    elements.status.textContent = "Team profiles could not be loaded.";
    elements.error.textContent = error.message || "Request failed.";
    elements.error.hidden = false;
  }
}

if (typeof document !== "undefined") loadTeamProfiles();