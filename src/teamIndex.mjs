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

function outcomeFields(outcome) {
  const sampleSize = Number(outcome?.count) || 0;
  const wins = Number(outcome?.wins) || 0;
  return {
    wins,
    sampleSize,
    winRate: sampleSize ? Number((wins / sampleSize).toFixed(4)) : null,
  };
}

function rankedEntries(counters, outcomes, eligibleGames) {
  return Object.fromEntries(TEAM_ROLE_ORDER.map((role) => [
    role,
    [...counters[role].entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) => rightCount - leftCount || leftName.localeCompare(rightName))
      .slice(0, 3)
      .map(([champion, count]) => ({
        champion,
        count,
        ratePerGame: eligibleGames ? Number((count / eligibleGames).toFixed(4)) : 0,
        ...outcomeFields(outcomes?.[role].get(champion)),
      })),
  ]));
}

function allPickEntries(counters, outcomes, eligibleGames) {
  return Object.fromEntries(TEAM_ROLE_ORDER.map((role) => {
    const ranked = [...counters[role].entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) => rightCount - leftCount || leftName.localeCompare(rightName));
    const highestCount = ranked[0]?.[1] ?? 0;
    return [role, ranked.map(([champion, count]) => ({
      champion,
      count,
      ratePerGame: eligibleGames ? Number((count / eligibleGames).toFixed(4)) : 0,
      ...outcomeFields(outcomes?.[role].get(champion)),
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

function incrementOutcome(counter, name, won) {
  if (won === null) return;
  const outcome = counter.get(name) ?? { count: 0, wins: 0 };
  outcome.count += 1;
  if (won) outcome.wins += 1;
  counter.set(name, outcome);
}

function topPlayerEntries(counters, outcomes, winsKey = "wins") {
  return Object.fromEntries(TEAM_ROLE_ORDER.flatMap((role) => {
    const entries = [...counters[role].entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) => rightCount - leftCount || leftName.localeCompare(rightName));
    if (!entries.length) return [];
    return [[role, entries.slice(0, 3).map(([champion, count]) => {
      const fields = outcomeFields(outcomes[role].get(champion));
      return {
        champion,
        count,
        [winsKey]: fields.wins,
        sampleSize: fields.sampleSize,
        winRate: fields.winRate,
      };
    })]];
  }));
}

function playerRecordsFor(aggregate) {
  return [...aggregate.playerRecords.values()]
    .map((player) => ({
      name: player.name,
      roles: TEAM_ROLE_ORDER.filter((role) => player.roles.has(role)),
      wins: player.wins,
      sampleSize: player.sampleSize,
      winRate: player.sampleSize ? Number((player.wins / player.sampleSize).toFixed(4)) : null,
      teamBanContextByRole: topPlayerEntries(player.banCounters, player.banOutcomes, "teamWins"),
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "en-US"));
}

function addPlayerGame(aggregate, game, teamId, teamWon, rolesByChampion) {
  if (teamWon === null) return;
  const activePlayers = (Array.isArray(game.players) ? game.players : [])
    .filter((player) => String(player?.teamId ?? "") === teamId
      && String(player?.participationStatus ?? "").toLocaleLowerCase("en-US") === "active"
      && String(player?.name ?? "").trim());
  const seen = new Set();
  const teamBans = (Array.isArray(game.draftActions) ? game.draftActions : [])
    .filter((action) => String(action?.teamId ?? "") === teamId
      && String(action?.type ?? "").toLocaleLowerCase("en-US") === "ban")
    .map((action) => String(action?.champion ?? "").trim())
    .filter(Boolean);

  for (const player of activePlayers) {
    const name = String(player.name).trim();
    const key = String(player.playerId ?? normalizedName(name));
    if (seen.has(key)) continue;
    seen.add(key);
    let record = aggregate.playerRecords.get(key);
    if (!record) {
      record = {
        name,
        roles: new Set(),
        wins: 0,
        sampleSize: 0,
        banCounters: createCounterMap(),
        banOutcomes: createCounterMap(),
      };
      aggregate.playerRecords.set(key, record);
    }
    record.sampleSize += 1;
    if (teamWon) record.wins += 1;

    const champion = String(player.champion ?? "").trim();
    const pickedRoles = rolesByChampion.get(normalizedName(champion)) ?? [];
    if (champion && pickedRoles.length === 1) {
      const [role] = pickedRoles;
      record.roles.add(role);
    }

    for (const bannedChampion of teamBans) {
      for (const role of rolesByChampion.get(normalizedName(bannedChampion)) ?? []) {
        incrementCounter(record.banCounters[role], bannedChampion);
        incrementOutcome(record.banOutcomes[role], bannedChampion, teamWon);
      }
    }
  }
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
    pickOutcomes: createCounterMap(),
    banOutcomes: createCounterMap(),
    record: { wins: 0, total: 0 },
    playerRecords: new Map(),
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
      const winnerTeamId = String(game.winnerTeamId ?? "");
      const hasVerifiedWinner = winnerTeamId && game.teams.some((candidate) => String(candidate?.id ?? "") === winnerTeamId);
      const teamWon = hasVerifiedWinner ? winnerTeamId === teamId : null;
      if (teamWon !== null) {
        aggregate.record.total += 1;
        if (teamWon) aggregate.record.wins += 1;
      }

      for (const action of Array.isArray(game.draftActions) ? game.draftActions : []) {
        if (String(action?.teamId ?? "") !== teamId) continue;
        const type = String(action?.type ?? "").toLocaleLowerCase("en-US");
        if (type !== "pick" && type !== "ban") continue;
        const champion = String(action?.champion ?? "").trim();
        if (!champion) continue;
        const roles = rolesByChampion.get(normalizedName(champion)) ?? [];
        const counters = type === "pick" ? aggregate.pickCounters : aggregate.banCounters;
        const outcomes = type === "pick" ? aggregate.pickOutcomes : aggregate.banOutcomes;
        for (const role of roles) {
          incrementCounter(counters[role], champion);
          incrementOutcome(outcomes[role], champion, teamWon);
        }
      }

      addPlayerGame(aggregate, game, teamId, teamWon, rolesByChampion);

      const tempo = game.firstObjectivesByTeam?.[teamId] ?? {};
      const voidgrubSeconds = finiteSeconds(tempo.firstVoidgrubSeconds);
      const dragonSeconds = finiteSeconds(tempo.firstDragonSeconds);
      if (voidgrubSeconds !== null) aggregate.firstVoidgrubTimes.push(voidgrubSeconds);
      if (dragonSeconds !== null) aggregate.firstDragonTimes.push(dragonSeconds);
    }
  }

  return {
    schemaVersion: 3,
    source: {
      label: "Empirical GRID aggregate",
      description: "Finished, session-valid games with available GRID event feeds; only aggregate player records by public name are included, never raw player IDs or event rows.",
    },
    roleTagBasis: "Heuristic curated champion-role map; team actions can appear under multiple mapped roles, while player roles are assigned only when a picked champion has one mapped role.",
    rateBasis: "Action frequencies use eligible team games; win rates use finished games with a verified winner and report wins over the relevant team, player, pick, or ban sample. These descriptive intervals are not predictions or causal claims.",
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
        record: { ...aggregate.record },
        playerRecords: playerRecordsFor(aggregate),
        picksByRole: allPickEntries(aggregate.pickCounters, aggregate.pickOutcomes, eligibleGames),
        topPicksByRole: rankedEntries(aggregate.pickCounters, aggregate.pickOutcomes, eligibleGames),
        topBansByRole: rankedEntries(aggregate.banCounters, aggregate.banOutcomes, eligibleGames),
        tempoFingerprint: {
          firstVoidgrub: tempoAverage(aggregate.firstVoidgrubTimes),
          firstDragon: tempoAverage(aggregate.firstDragonTimes),
        },
      };
    }),
  };
}