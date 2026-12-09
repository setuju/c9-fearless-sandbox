export const TEAM_ROLE_ORDER = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];

export const TEAM_PROFILES = [
  { name: "Karmine Corp", aliases: ["karminecorp"] },
  { name: "Cloud9 Kia", aliases: ["cloud9kia", "c9kia"] },
];

const TEAM_NAMES_BY_ALIAS = new Map(
  TEAM_PROFILES.flatMap((team) => team.aliases.map((alias) => [alias, team.name])),
);

function normalizedName(value) {
  return String(value ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

export function canonicalTeamName(value) {
  return TEAM_NAMES_BY_ALIAS.get(normalizedName(value)) ?? null;
}

export function parseCsv(contents) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index];
    if (quoted) {
      if (character === '"' && contents[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && contents[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("CSV has an unterminated quoted field.");
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return [];

  const headers = rows.shift();
  if (headers[0]?.startsWith("\uFEFF")) headers[0] = headers[0].slice(1);
  return rows.map((values) => Object.fromEntries(
    headers.map((header, index) => [header, values[index] ?? ""]),
  ));
}

function createCounterMap() {
  return Object.fromEntries(TEAM_ROLE_ORDER.map((role) => [role, new Map()]));
}

function incrementCounter(counter, name) {
  counter.set(name, (counter.get(name) ?? 0) + 1);
}

function rankedEntries(counters, eligibleGames) {
  return Object.fromEntries(TEAM_ROLE_ORDER.map((role) => [
    role,
    [...counters[role].entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) => rightCount - leftCount || leftName.localeCompare(rightName))
      .slice(0, 3)
      .map(([champion, count]) => ({
        champion,
        count,
        ratePerGame: eligibleGames ? Number((count / eligibleGames).toFixed(4)) : 0,
      })),
  ]));
}

function allPickEntries(counters, eligibleGames) {
  return Object.fromEntries(TEAM_ROLE_ORDER.map((role) => {
    const ranked = [...counters[role].entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) => rightCount - leftCount || leftName.localeCompare(rightName));
    const highestCount = ranked[0]?.[1] ?? 0;
    return [role, ranked.map(([champion, count]) => ({
      champion,
      count,
      ratePerGame: eligibleGames ? Number((count / eligibleGames).toFixed(4)) : 0,
      comfortScore: eligibleGames >= 2 && highestCount
        ? Math.round((count / highestCount) * 100)
        : null,
    }))];
  }));
}

function tempoAverage(values) {
  return {
    averageSeconds: values.length
      ? Number((values.reduce((total, value) => total + value, 0) / values.length).toFixed(1))
      : null,
    sampleSize: values.length,
  };
}

function finiteSeconds(value) {
  if (value === null || value === undefined || value === "") return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

export function buildTeamIndex(games, championRoleData) {
  const champions = championRoleData?.champions ?? championRoleData ?? {};
  const rolesByChampion = new Map(Object.entries(champions).map(([name, value]) => [
    normalizedName(name),
    [...new Set((Array.isArray(value?.roles) ? value.roles : [])
      .map((role) => String(role).toLocaleUpperCase("en-US"))
      .filter((role) => TEAM_ROLE_ORDER.includes(role)))],
  ]));
  const accumulators = new Map(TEAM_PROFILES.map(({ name }) => [name, {
    series: new Set(),
    gameKeys: new Set(),
    pickCounters: createCounterMap(),
    banCounters: createCounterMap(),
    firstVoidgrubTimes: [],
    firstDragonTimes: [],
  }]));

  for (const game of Array.isArray(games) ? games : []) {
    if (game?.eligible !== true || !Array.isArray(game.teams)) continue;
    const seriesId = String(game.seriesId ?? "");
    const gameNumber = String(game.gameNumber ?? "");
    if (!seriesId || !gameNumber) continue;
    const gameKey = `${seriesId}:${gameNumber}`;

    for (const team of game.teams) {
      const teamName = canonicalTeamName(team?.name);
      const aggregate = accumulators.get(teamName);
      const teamId = String(team?.id ?? "");
      if (!aggregate || !teamId || aggregate.gameKeys.has(gameKey)) continue;
      aggregate.gameKeys.add(gameKey);
      aggregate.series.add(seriesId);

      for (const action of Array.isArray(game.draftActions) ? game.draftActions : []) {
        if (String(action?.teamId ?? "") !== teamId) continue;
        const type = String(action?.type ?? "").toLocaleLowerCase("en-US");
        if (type !== "pick" && type !== "ban") continue;
        const champion = String(action?.champion ?? "").trim();
        if (!champion) continue;
        const roles = rolesByChampion.get(normalizedName(champion)) ?? [];
        const counters = type === "pick" ? aggregate.pickCounters : aggregate.banCounters;
        for (const role of roles) incrementCounter(counters[role], champion);
      }

      const tempo = game.firstObjectivesByTeam?.[teamId] ?? {};
      const voidgrubSeconds = finiteSeconds(tempo.firstVoidgrubSeconds);
      const dragonSeconds = finiteSeconds(tempo.firstDragonSeconds);
      if (voidgrubSeconds !== null) aggregate.firstVoidgrubTimes.push(voidgrubSeconds);
      if (dragonSeconds !== null) aggregate.firstDragonTimes.push(dragonSeconds);
    }
  }

  return {
    schemaVersion: 2,
    source: {
      label: "Empirical GRID aggregate",
      description: "Finished, session-valid games with available GRID event feeds; no raw events or player rows are included.",
    },
    roleTagBasis: "Heuristic curated champion-role map; flexible champions are counted under each mapped role, not an observed lane assignment.",
    rateBasis: "Observed champion actions per eligible team game; these are not win rates or predictions.",
    comfortScoreBasis: "Heuristic relative pick-frequency score: champion picks divided by the most-picked champion in the same curated role, scaled to 100; only computed with at least two eligible games.",
    minimumEligibleGamesForComfortScore: 2,
    minimumSeriesForInterpretation: 5,
    teams: TEAM_PROFILES.map(({ name }) => {
      const aggregate = accumulators.get(name);
      const eligibleGames = aggregate.gameKeys.size;
      return {
        name,
        totalSeriesPlayed: aggregate.series.size,
        eligibleGames,
        picksByRole: allPickEntries(aggregate.pickCounters, eligibleGames),
        topPicksByRole: rankedEntries(aggregate.pickCounters, eligibleGames),
        topBansByRole: rankedEntries(aggregate.banCounters, eligibleGames),
        tempoFingerprint: {
          firstVoidgrub: tempoAverage(aggregate.firstVoidgrubTimes),
          firstDragon: tempoAverage(aggregate.firstDragonTimes),
        },
      };
    }),
  };
}