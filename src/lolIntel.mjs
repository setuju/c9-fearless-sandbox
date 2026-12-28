import { wilsonInterval } from "../public/wilson.mjs";

export const INTEL_SCHEMA_VERSION = 1;
export const EXTRACTOR_VERSION = 2;
export const INSUFFICIENT_BELOW = 3;
export const LOW_BELOW = 8;
export const MEDIUM_BELOW = 20;
export const POLICY_MIN_SAMPLE = 5;
export const PHASE_EDGES = { early: 15, mid: 25 };
export const ROSTER_PLAYED_STATUSES = new Set(["active"]);
export const LABEL_LEGEND = {
  MEASURED: "Counted directly from GRID meta CSVs or event feeds.",
  DERIVED: "Deterministic arithmetic over measured counts: rates, Wilson 95% intervals, matrices.",
  HEURISTIC: "Proxy or estimate with a stated assumption; never a measured rate.",
  ADVISORY: "Coaching or drafting suggestion built from DERIVED data; always carries sample size and caveat.",
};
export const GAPS = [
  "Lane and role context is not present in the event envelopes used here, so death attribution is by killer champion only.",
  "Composition archetypes need a role or archetype taxonomy and are not computed.",
  "Gold and XP timelines are not extracted; tempo uses kills, objectives, picks, bans, and game duration.",
  "Tournament deltas use the event name from lol/series.csv; stage-level deltas are not computed.",
];

const OBJECTIVE_KIND = {
  slayBaron: "baron",
  slayElderDragon: "elder",
  slayRiftHerald: "herald",
  slayVoidGrub: "grub",
  slayRiftScuttlerTop: "scuttler",
  slayRiftScuttlerBot: "scuttler",
};

export function objectiveKind(suffix) {
  if (OBJECTIVE_KIND[suffix]) return OBJECTIVE_KIND[suffix];
  if (/^slay.+Drake$/.test(suffix)) return "dragon";
  return "other";
}

export function isTrue(value) {
  return /^(true|1|yes)$/i.test(String(value ?? "").trim());
}

function clean(value) {
  return String(value ?? "").trim();
}

function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function splitList(value) {
  return clean(value).split(";").map((item) => item.trim()).filter(Boolean);
}

function round(value, places = 4) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function incr(map, key, by = 1) {
  map.set(key, (map.get(key) || 0) + by);
}

function topEntries(map, limit) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit);
}

function phaseOf(minute) {
  if (minute === null || minute === undefined) return null;
  if (minute < PHASE_EDGES.early) return "early";
  if (minute < PHASE_EDGES.mid) return "mid";
  return "late";
}

export function confidenceFor(sample) {
  if (sample < INSUFFICIENT_BELOW) return "INSUFFICIENT";
  if (sample < LOW_BELOW) return "LOW";
  if (sample < MEDIUM_BELOW) return "MEDIUM";
  return "HIGH";
}

export function rateBlock(wins, total) {
  const shown = total >= INSUFFICIENT_BELOW;
  const interval = shown ? wilsonInterval(wins, total) : null;
  return {
    wins,
    total,
    rate: shown ? round(wins / total) : null,
    wilson95: interval ? { lower: round(interval.lower), upper: round(interval.upper) } : null,
    confidence: confidenceFor(total),
  };
}

export function parseCsv(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  if (rows.length === 0) return { records: [], malformedRows: 0 };
  const header = rows[0].map((name) => name.trim());
  let malformedRows = 0;
  const records = rows.slice(1).map((cols) => {
    if (cols.length !== header.length) malformedRows += 1;
    return Object.fromEntries(header.map((name, position) => [name, (cols[position] ?? "").trim()]));
  });
  return { records, malformedRows };
}

function ensureGame(games, gameId) {
  if (!games.has(gameId)) {
    games.set(gameId, {
      gameId,
      startedAt: null,
      startedMs: null,
      durationSeconds: null,
      winner: null,
      picks: [],
      bans: [],
      kills: [],
      objectives: [],
      purchases: [],
    });
  }
  return games.get(gameId);
}

function teamOf(object) {
  const teamId = object?.state?.teamId;
  return teamId === undefined || teamId === null ? null : String(teamId);
}

function clockOf(game, target) {
  const seconds = target?.state?.clock?.currentSeconds;
  if (Number.isFinite(seconds) && seconds > 0) {
    game.durationSeconds = Math.max(game.durationSeconds ?? 0, seconds);
  }
}

export function extractSeriesFacts(envelopes) {
  const stats = {
    envelopes: envelopes.length,
    duplicateEnvelopes: 0,
    events: 0,
    duplicateEvents: 0,
    unassignedEvents: 0,
    malformedEvents: 0,
    typeCounts: {},
    seriesId: null,
  };
  const games = new Map();
  const seenEnvelopes = new Set();
  const seenEvents = new Set();
  const pending = { picks: [], bans: [] };
  let active = null;
  let seriesWinner = null;
  const ordered = [...envelopes].sort((a, b) => num(a.sequenceNumber) - num(b.sequenceNumber));

  for (const envelope of ordered) {
    if (envelope.id) {
      if (seenEnvelopes.has(envelope.id)) {
        stats.duplicateEnvelopes += 1;
        continue;
      }
      seenEnvelopes.add(envelope.id);
    }
    stats.seriesId ??= envelope.seriesId ? String(envelope.seriesId) : null;
    const occurredMs = Date.parse(envelope.occurredAt);

    for (const event of envelope.events || []) {
      stats.events += 1;
      if (event.id) {
        if (seenEvents.has(event.id)) {
          stats.duplicateEvents += 1;
          continue;
        }
        seenEvents.add(event.id);
      }
      const type = String(event.type ?? "");
      stats.typeCounts[type] = (stats.typeCounts[type] || 0) + 1;

      if (type === "series-started-game") {
        const startedGame = event.actor?.stateDelta?.games?.find((g) => g.started) || event.actor?.stateDelta?.games?.[0];
        const gameId = startedGame?.id ? String(startedGame.id) : null;
        if (!gameId) {
          stats.malformedEvents += 1;
          continue;
        }
        const game = ensureGame(games, gameId);
        const startedAt = startedGame?.startedAt || envelope.occurredAt || null;
        const startedMs = Date.parse(startedAt);
        game.startedAt = startedAt;
        game.startedMs = Number.isFinite(startedMs) ? startedMs : null;
        game.picks.push(...pending.picks);
        game.bans.push(...pending.bans);
        pending.picks = [];
        pending.bans = [];
        active = gameId;
        continue;
      }

      if (type === "team-picked-character" || type === "team-banned-character") {
        const teamId = event.actor?.id ? String(event.actor.id) : null;
        const champion = event.target?.state?.name ?? event.target?.stateDelta?.name;
        if (!teamId || !champion) {
          stats.malformedEvents += 1;
          continue;
        }
        const entry = { team: teamId, champion: String(champion) };
        const isPick = type === "team-picked-character";
        if (active && games.has(active)) {
          (isPick ? games.get(active).picks : games.get(active).bans).push(entry);
        } else {
          (isPick ? pending.picks : pending.bans).push(entry);
        }
        continue;
      }

      if (type === "team-won-series") {
        if (event.actor?.id) seriesWinner = String(event.actor.id);
        continue;
      }

      const game = active ? games.get(active) : null;
      if (!game) {
        if (type === "player-killed-player" || type === "team-destroyed-tower" || type.startsWith("player-completed-slay")) {
          stats.unassignedEvents += 1;
        }
        continue;
      }
      const minute = Number.isFinite(game.startedMs) && Number.isFinite(occurredMs)
        ? round((occurredMs - game.startedMs) / 60000, 2)
        : null;

      if (type === "player-killed-player") {
        game.kills.push({
          t: minute,
          killer: String(event.actor?.id ?? ""),
          killerTeam: teamOf(event.actor),
          victim: String(event.target?.id ?? ""),
          victimTeam: teamOf(event.target),
        });
      } else if (type === "player-purchased-item") {
        const item = event.target?.state?.name ?? event.target?.stateDelta?.name;
        if (event.action === "purchased" && item) {
          game.purchases.push({ player: String(event.actor?.id ?? ""), team: teamOf(event.actor), item: String(item) });
        }
      } else if (type === "team-destroyed-tower") {
        game.objectives.push({ kind: "tower", t: minute, team: String(event.actor?.id ?? ""), player: null });
      } else if (type.startsWith("player-completed-slay")) {
        game.objectives.push({
          kind: objectiveKind(type.slice("player-completed-".length)),
          t: minute,
          team: teamOf(event.actor),
          player: String(event.actor?.id ?? ""),
        });
      } else if (type === "team-won-game") {
        if (event.actor?.id) game.winner = String(event.actor.id);
        clockOf(game, event.target);
      } else if (type === "series-ended-game") {
        clockOf(game, event.target);
        active = null;
      }
    }
  }

  stats.unassignedEvents += pending.picks.length + pending.bans.length;
  return {
    seriesId: stats.seriesId,
    seriesWinner,
    games: [...games.values()].map(({ startedMs, ...rest }) => rest),
    stats,
  };
}

function teamProfileSummary(teamId, info, entries, seriesList, allGamesForTeam) {
  const played = entries.length;
  const wins = entries.filter((entry) => entry.won).length;
  const feedEntries = entries.filter((entry) => entry.feed);
  const withFeed = feedEntries.length;

  const groupRecord = (keyOf) => {
    const map = new Map();
    for (const entry of entries) {
      const key = keyOf(entry);
      if (key === null || key === undefined) continue;
      const current = map.get(key) || { key, wins: 0, total: 0 };
      current.total += 1;
      if (entry.won) current.wins += 1;
      map.set(key, current);
    }
    return [...map.values()]
      .sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key)))
      .map((item) => ({ key: item.key, ...rateBlock(item.wins, item.total) }));
  };

  const teamSeries = seriesList.filter((series) => series.teams.includes(teamId));
  const seriesWins = teamSeries.filter((series) => series.winnerTeamId === teamId).length;

  let lostG1 = 0;
  let lostG1Won = 0;
  let wonG1 = 0;
  let wonG1Converted = 0;
  for (const series of teamSeries) {
    if (series.games.length < 2) continue;
    const firstWon = series.games[0].winnerTeamId === teamId;
    const seriesWon = series.winnerTeamId === teamId;
    if (firstWon) {
      wonG1 += 1;
      if (seriesWon) wonG1Converted += 1;
    } else {
      lostG1 += 1;
      if (seriesWon) lostG1Won += 1;
    }
  }

  const killsByChampion = new Map();
  const picks = new Map();
  const bans = new Map();
  const pressure = new Map();
  let killsFor = 0;
  let deathsAgainst = 0;
  let unattributedDeaths = 0;
  const phases = {
    early: { for: 0, against: 0 },
    mid: { for: 0, against: 0 },
    late: { for: 0, against: 0 },
  };
  let unplacedKills = 0;
  const deathsByVictim = new Map();
  let towerGames = 0;
  let towerFirst = 0;
  let dragonGames = 0;
  let dragonFirst = 0;
  let baronGames = 0;
  let baronFirst = 0;
  let towers = 0;
  let dragons = 0;
  let barons = 0;
  let durationSum = 0;
  let durationCount = 0;
  const trend = [];

  for (const entry of feedEntries) {
    const feed = entry.feed;
    const gameId = feed.gameId;
    const trendRow = {
      gameId,
      startedAt: entry.game.startedAt ?? null,
      won: entry.won,
      side: entry.side,
      durationMinutes: feed.durationSeconds ? round(feed.durationSeconds / 60, 1) : null,
      kills: 0,
      deaths: 0,
      towers: 0,
      dragons: 0,
      barons: 0,
    };
    const ownPicks = new Set(feed.picks.filter((pick) => pick.team === teamId).map((pick) => pick.champion));
    for (const champion of ownPicks) incr(picks, champion);
    const ownBans = new Set(feed.bans.filter((ban) => ban.team === teamId).map((ban) => ban.champion));
    for (const champion of ownBans) incr(bans, champion);
    const againstBans = new Set(feed.bans.filter((ban) => ban.team !== teamId).map((ban) => ban.champion));
    for (const champion of againstBans) incr(pressure, champion);

    if (feed.durationSeconds) {
      durationSum += feed.durationSeconds;
      durationCount += 1;
    }

    for (const kill of feed.kills) {
      const killerTeam = entry.playerTeam(gameId, kill.killer, kill.killerTeam);
      const victimTeam = entry.playerTeam(gameId, kill.victim, kill.victimTeam);
      const phase = phaseOf(kill.t);
      if (phase === null) unplacedKills += 1;
      if (killerTeam === teamId) {
        killsFor += 1;
        trendRow.kills += 1;
        if (phase) phases[phase].for += 1;
        const champion = entry.championOf(gameId, kill.killer);
        if (champion) incr(killsByChampion, champion);
      }
      if (victimTeam === teamId) {
        deathsAgainst += 1;
        trendRow.deaths += 1;
        if (phase) phases[phase].against += 1;
        const killerChampion = entry.championOf(gameId, kill.killer);
        if (!killerChampion) unattributedDeaths += 1;
        const victimKey = kill.victim;
        const victimEntry = deathsByVictim.get(victimKey) || { deaths: 0, killers: new Map() };
        victimEntry.deaths += 1;
        if (killerChampion) incr(victimEntry.killers, killerChampion);
        deathsByVictim.set(victimKey, victimEntry);
      }
    }

    const firstOf = (kind) => feed.objectives.find((objective) => objective.kind === kind);
    const firstTower = firstOf("tower");
    if (firstTower) {
      towerGames += 1;
      if (firstTower.team === teamId) towerFirst += 1;
    }
    const firstDragon = firstOf("dragon");
    if (firstDragon) {
      dragonGames += 1;
      if (firstDragon.team === teamId) dragonFirst += 1;
    }
    const firstBaron = firstOf("baron");
    if (firstBaron) {
      baronGames += 1;
      if (firstBaron.team === teamId) baronFirst += 1;
    }
    towers += feed.objectives.filter((objective) => objective.kind === "tower" && objective.team === teamId).length;
    dragons += feed.objectives.filter((objective) => objective.kind === "dragon" && objective.team === teamId).length;
    barons += feed.objectives.filter((objective) => objective.kind === "baron" && objective.team === teamId).length;
    trendRow.towers = feed.objectives.filter((objective) => objective.kind === "tower" && objective.team === teamId).length;
    trendRow.dragons = feed.objectives.filter((objective) => objective.kind === "dragon" && objective.team === teamId).length;
    trendRow.barons = feed.objectives.filter((objective) => objective.kind === "baron" && objective.team === teamId).length;
    trend.push(trendRow);
  }

  const perGame = (value) => (withFeed ? round(value / withFeed) : null);
  const deathsTotal = deathsAgainst;
  const killedBy = topEntries(
    new Map([...deathsByVictim.values()].reduce((acc, victim) => {
      for (const [champion, count] of victim.killers) incr(acc, champion, count);
      return acc;
    }, new Map())),
    8,
  ).map(([champion, deaths]) => ({
    champion,
    deaths,
    share: deathsTotal ? round(deaths / deathsTotal) : null,
    confidence: confidenceFor(deathsTotal),
  }));

  const victimLeaders = [...deathsByVictim.entries()]
    .sort((a, b) => b[1].deaths - a[1].deaths || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([playerId, victim]) => {
      const [topKiller] = topEntries(victim.killers, 1)[0] ?? [null, 0];
      return {
        playerId,
        playerName: entry_playerName(entries, playerId),
        deaths: victim.deaths,
        topKillerChampion: topKiller,
      };
    });

  const banPressure = topEntries(pressure, 8).map(([champion, games]) => ({
    champion,
    games,
    rate: withFeed ? round(games / withFeed) : null,
    label: "HEURISTIC",
  }));

  const profile = {
    id: teamId,
    name: info.name,
    aliases: info.aliases,
    coverage: {
      gamesFinished: played,
      gamesWithFeed: withFeed,
      coveragePct: played ? round(withFeed / played) : null,
      confidence: confidenceFor(played),
    },
    record: {
      games: rateBlock(wins, played),
      series: rateBlock(seriesWins, teamSeries.length),
      bySide: {
        blue: rateBlock(entries.filter((e) => e.won && e.side === "blue").length, entries.filter((e) => e.side === "blue").length),
        red: rateBlock(entries.filter((e) => e.won && e.side === "red").length, entries.filter((e) => e.side === "red").length),
      },
      byPatch: groupRecord((entry) => entry.patch),
      byEvent: groupRecord((entry) => entry.event),
    },
    resilience: {
      lostGame1Series: rateBlock(lostG1Won, lostG1),
      wonGame1Series: rateBlock(wonG1Converted, wonG1),
    },
    draft: {
      gamesWithFeed: withFeed,
      topPicks: topEntries(picks, 12).map(([champion, count]) => ({
        champion,
        picks: count,
        rate: perGame(count),
      })),
      topBans: topEntries(bans, 12).map(([champion, count]) => ({
        champion,
        bans: count,
        rate: perGame(count),
      })),
      banPressureAgainst: banPressure,
    },
    tempo: {
      gamesWithFeed: withFeed,
      avgDurationMinutes: durationCount ? round(durationSum / durationCount / 60, 1) : null,
      killsPerGame: perGame(killsFor),
      deathsPerGame: perGame(deathsAgainst),
      firstTower: rateBlock(towerFirst, towerGames),
      firstDragon: rateBlock(dragonFirst, dragonGames),
      firstBaron: rateBlock(baronFirst, baronGames),
      towersPerGame: perGame(towers),
      dragonsPerGame: perGame(dragons),
      baronsPerGame: perGame(barons),
      phases: Object.fromEntries(Object.entries(phases).map(([phase, counts]) => [phase, {
        kills: counts.for,
        deaths: counts.against,
        killsPerGame: perGame(counts.for),
        deathsPerGame: perGame(counts.against),
      }])),
      unplacedKills,
    },
    deathAttribution: {
      deaths: deathsTotal,
      unattributedDeaths,
      killedBy,
      victimLeaders,
      killsByChampion: topEntries(killsByChampion, 12).map(([champion, kills]) => ({ champion, kills })),
    },
    seriesCount: teamSeries.length,
    seriesTrend: seriesTrendOf(teamId, teamSeries),
    trend: { label: "MEASURED", games: trend.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))) },
    allGamesCount: allGamesForTeam,
  };
  return profile;
}

function entry_playerName(entries, playerId) {
  for (const entry of entries) {
    const name = entry.nameOf(playerId);
    if (name) return name;
  }
  return null;
}

function seriesTrendOf(teamId, teamSeries) {
  return teamSeries
    .map((series) => {
      const opponentId = series.teams.find((id) => id !== teamId) ?? null;
      return {
        seriesId: series.seriesId,
        event: series.event,
        opponentId,
        score: [series.wins[teamId] ?? 0, series.wins[opponentId] ?? 0],
        won: series.winnerTeamId === teamId,
        startedAt: series.games[0]?.startedAt ?? null,
        label: "MEASURED",
      };
    })
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
}

export function itemIntel(items, feedGames) {
  const guarded = feedGames >= INSUFFICIENT_BELOW;
  const topItems = [...items.entries()]
    .sort((a, b) => b[1].games.size - a[1].games.size || b[1].purchases - a[1].purchases || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([item, value]) => ({
      item,
      purchases: value.purchases,
      gamesWithItem: value.games.size,
      gameShare: guarded ? round(value.games.size / feedGames) : null,
    }));
  return {
    gamesWithFeed: feedGames,
    confidence: confidenceFor(feedGames),
    distinctItems: items.size,
    topItems,
    tags: { purchases: "MEASURED", gameShare: "DERIVED" },
  };
}

export function buildPolicyNotes(profile) {
  const notes = [];
  const deaths = profile.deathAttribution.deaths;
  const top = profile.deathAttribution.killedBy[0];
  if (top && deaths >= POLICY_MIN_SAMPLE && top.share >= 0.2) {
    notes.push({
      label: "ADVISORY",
      statement: `Deaths for this team concentrate on ${top.champion}: ${top.deaths} of ${deaths} deaths (${Math.round(top.share * 100)}%). Plan vision and peel around that champion.`,
      basis: { deaths, feedGames: profile.draft.gamesWithFeed },
      caveat: "Killer champion comes from the roster join; lane and context are not available.",
    });
  }
  const pressure = profile.draft.banPressureAgainst[0];
  if (pressure && profile.draft.gamesWithFeed >= POLICY_MIN_SAMPLE && pressure.rate >= 0.5) {
    notes.push({
      label: "ADVISORY",
      statement: `Opponents banned ${pressure.champion} in ${pressure.games} of ${profile.draft.gamesWithFeed} games against this team. Prepare a second option before the draft.`,
      basis: { games: profile.draft.gamesWithFeed },
      caveat: "Ban pressure is a heuristic proxy for the team's pool, not a measured rate of availability.",
    });
  }
  const comeback = profile.resilience.lostGame1Series;
  if (comeback.total >= POLICY_MIN_SAMPLE && comeback.rate !== null) {
    notes.push({
      label: "ADVISORY",
      statement: `After losing Game 1 this team won ${comeback.wins} of ${comeback.total} series (${Math.round(comeback.rate * 100)}%). ${comeback.rate >= 0.5 ? "Do not assume a Game 1 loss ends their series." : "A Game 1 loss is a meaningful signal in series planning."}`,
      basis: { series: comeback.total },
      caveat: "Series with at least two finished, session-valid games only; small samples are flagged by confidence.",
    });
  }
  return notes;
}

export function buildLolIntel({
  teamRows = [],
  playerRows = [],
  gameRows = [],
  rosterRows = [],
  seriesRows = [],
  feeds = [],
  telemetry = {},
  generatedAt = new Date().toISOString(),
}) {
  const onlyLol = (rows) => rows.filter((row) => clean(row.title) === "lol");

  const teamInfo = new Map();
  for (const row of onlyLol(teamRows)) {
    teamInfo.set(clean(row.team_id), {
      name: clean(row.name),
      otherNames: splitList(row.other_names),
      firstSeen: clean(row.first_seen) || null,
      lastSeen: clean(row.last_seen) || null,
    });
  }
  const playerInfo = new Map();
  for (const row of onlyLol(playerRows)) {
    playerInfo.set(clean(row.player_id), { name: clean(row.name), otherNames: splitList(row.other_names) });
  }
  const eventBySeries = new Map();
  for (const row of seriesRows) eventBySeries.set(clean(row.series_id), clean(row.event) || "unknown");

  const allGames = onlyLol(gameRows).map((row) => ({
    gameId: clean(row.game_id),
    seriesId: clean(row.series_id),
    gameNumber: num(row.game_number),
    patch: clean(row.patch) || "unknown",
    startedAt: clean(row.started_at) || null,
    finished: isTrue(row.finished),
    sessionValid: isTrue(row.session_valid),
    winnerTeamId: clean(row.winner_team_id) || null,
    teams: [clean(row.team1_id), clean(row.team2_id)],
    sides: { [clean(row.team1_id)]: clean(row.team1_side) || null, [clean(row.team2_id)]: clean(row.team2_side) || null },
    names: { [clean(row.team1_id)]: clean(row.team1_name), [clean(row.team2_id)]: clean(row.team2_name) },
  }));
  const validGames = allGames.filter((game) => game.finished && game.sessionValid
    && game.teams[0] && game.teams[1] && game.teams[0] !== game.teams[1]
    && game.teams.includes(game.winnerTeamId));
  const validGameIds = new Set(validGames.map((game) => game.gameId));

  const rosterByGame = new Map();
  const rosterStatusCounts = {};
  for (const row of onlyLol(rosterRows)) {
    const status = clean(row.participation_status) || "unknown";
    rosterStatusCounts[status] = (rosterStatusCounts[status] || 0) + 1;
    if (!ROSTER_PLAYED_STATUSES.has(status)) continue;
    const gameId = clean(row.game_id);
    if (!rosterByGame.has(gameId)) rosterByGame.set(gameId, new Map());
    rosterByGame.get(gameId).set(clean(row.player_id), {
      teamId: clean(row.team_id),
      playerName: clean(row.player_name),
      championName: clean(row.character_name),
      side: clean(row.side) || null,
    });
  }

  const feedByGame = new Map();
  for (const feed of feeds) {
    for (const game of feed.games) feedByGame.set(game.gameId, game);
  }

  const playerTeam = (gameId, playerId, fallback) => rosterByGame.get(gameId)?.get(playerId)?.teamId ?? fallback ?? null;
  const championOf = (gameId, playerId) => rosterByGame.get(gameId)?.get(playerId)?.championName || null;
  const nameOf = (playerId) => {
    for (const roster of rosterByGame.values()) {
      const row = roster.get(playerId);
      if (row?.playerName) return row.playerName;
    }
    return playerInfo.get(playerId)?.name || null;
  };

  const seriesGroups = new Map();
  for (const game of allGames) {
    if (!seriesGroups.has(game.seriesId)) seriesGroups.set(game.seriesId, []);
    seriesGroups.get(game.seriesId).push(game);
  }
  const seriesList = [];
  for (const [seriesId, all] of seriesGroups) {
    const valid = all.filter((game) => validGameIds.has(game.gameId));
    if (valid.length === 0 || valid.length !== all.length) continue;
    const teams = [...new Set(valid.flatMap((game) => game.teams))];
    if (teams.length !== 2) continue;
    const wins = Object.fromEntries(teams.map((teamId) => [teamId, valid.filter((game) => game.winnerTeamId === teamId).length]));
    const [a, b] = teams;
    const winnerTeamId = wins[a] === wins[b] ? null : (wins[a] > wins[b] ? a : b);
    seriesList.push({
      seriesId,
      teams,
      wins,
      winnerTeamId,
      games: [...valid].sort((x, y) => x.gameNumber - y.gameNumber),
      event: eventBySeries.get(seriesId) || "unknown",
    });
  }

  const entriesByTeam = new Map();
  for (const game of validGames) {
    for (const teamId of game.teams) {
      if (!entriesByTeam.has(teamId)) entriesByTeam.set(teamId, []);
      entriesByTeam.get(teamId).push({
        teamId,
        game,
        won: game.winnerTeamId === teamId,
        side: game.sides[teamId] ?? null,
        patch: game.patch,
        event: eventBySeries.get(game.seriesId) || "unknown",
        feed: feedByGame.get(game.gameId) || null,
        playerTeam,
        championOf,
        nameOf,
      });
    }
  }

  const teams = [];
  for (const [teamId, entries] of entriesByTeam) {
    const aliasMap = new Map();
    let allGamesForTeam = 0;
    for (const game of allGames) {
      if (!game.teams.includes(teamId)) continue;
      allGamesForTeam += 1;
      const name = game.names[teamId];
      if (!name) continue;
      const current = aliasMap.get(name) || { name, firstSeen: game.startedAt, lastSeen: game.startedAt, source: "MEASURED" };
      if (game.startedAt && (!current.firstSeen || game.startedAt < current.firstSeen)) current.firstSeen = game.startedAt;
      if (game.startedAt && (!current.lastSeen || game.startedAt > current.lastSeen)) current.lastSeen = game.startedAt;
      aliasMap.set(name, current);
    }
    const info = teamInfo.get(teamId) || { name: null, otherNames: [], firstSeen: null, lastSeen: null };
    for (const other of info.otherNames) {
      if (!aliasMap.has(other)) aliasMap.set(other, { name: other, firstSeen: null, lastSeen: null, source: "MEASURED" });
    }
    const aliases = [...aliasMap.values()].sort((x, y) => String(x.firstSeen).localeCompare(String(y.firstSeen)));
    const name = info.name || aliases.at(-1)?.name || `Team ${teamId}`;
    const profile = teamProfileSummary(
      teamId,
      { name, aliases },
      entries,
      seriesList,
      allGamesForTeam,
    );
    profile.policy = buildPolicyNotes(profile);
    teams.push(profile);
  }
  teams.sort((a, b) => b.coverage.gamesFinished - a.coverage.gamesFinished || a.name.localeCompare(b.name));

  const playerMap = new Map();
  for (const game of validGames) {
    const roster = rosterByGame.get(game.gameId);
    if (!roster) continue;
    for (const [playerId, row] of roster) {
      if (!playerMap.has(playerId)) {
        playerMap.set(playerId, {
          playerId,
          name: row.playerName || playerInfo.get(playerId)?.name || playerId,
          teams: new Set(),
          games: new Set(),
          wins: 0,
          pool: new Map(),
          feedGames: new Set(),
          kills: 0,
          deaths: 0,
          objectives: 0,
          killedBy: new Map(),
          exposed: 0,
          items: new Map(),
        });
      }
      const player = playerMap.get(playerId);
      player.teams.add(row.teamId);
      player.games.add(game.gameId);
      if (game.winnerTeamId === row.teamId) player.wins += 1;
      if (!player.pool.has(row.championName)) player.pool.set(row.championName, { wins: 0, total: 0 });
      const poolEntry = player.pool.get(row.championName);
      poolEntry.total += 1;
      if (game.winnerTeamId === row.teamId) poolEntry.wins += 1;
    }
  }
  for (const game of validGames) {
    const feed = feedByGame.get(game.gameId);
    if (!feed) continue;
    for (const player of playerMap.values()) {
      if (!player.games.has(game.gameId)) continue;
      player.feedGames.add(game.gameId);
    }
    for (const kill of feed.kills) {
      const killer = playerMap.get(kill.killer);
      if (killer && killer.games.has(game.gameId)) killer.kills += 1;
      const victim = playerMap.get(kill.victim);
      if (victim && victim.games.has(game.gameId)) {
        victim.deaths += 1;
        const champion = championOf(game.gameId, kill.killer);
        if (champion) incr(victim.killedBy, champion);
      }
    }
    for (const objective of feed.objectives) {
      const participant = playerMap.get(objective.player);
      if (participant && participant.games.has(game.gameId)) participant.objectives += 1;
    }
    for (const purchase of feed.purchases || []) {
      const buyer = playerMap.get(purchase.player);
      if (!buyer || !buyer.games.has(game.gameId)) continue;
      if (!buyer.items.has(purchase.item)) buyer.items.set(purchase.item, { purchases: 0, games: new Set() });
      const itemEntry = buyer.items.get(purchase.item);
      itemEntry.purchases += 1;
      itemEntry.games.add(game.gameId);
    }
  }

  const players = [...playerMap.values()]
    .filter((player) => player.games.size >= 2)
    .sort((a, b) => b.games.size - a.games.size || a.name.localeCompare(b.name))
    .map((player) => {
      const pool = [...player.pool.entries()]
        .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
        .map(([champion, value]) => ({ champion, ...rateBlock(value.wins, value.total) }));
      const signature = pool.filter((item) => item.total >= 2).slice(0, 3).map((item) => item.champion);
      const flexCount = pool.filter((item) => item.total >= 2).length;
      const feedGames = player.feedGames.size;
      let exposed = 0;
      for (const gameId of player.feedGames) {
        const feed = feedByGame.get(gameId);
        const row = rosterByGame.get(gameId)?.get(player.playerId);
        if (!feed || !row) continue;
        const opponentBans = new Set(feed.bans.filter((ban) => ban.team !== row.teamId).map((ban) => ban.champion));
        if (signature.some((champion) => opponentBans.has(champion))) exposed += 1;
      }
      const killedBy = topEntries(player.killedBy, 6).map(([champion, deaths]) => ({
        champion,
        deaths,
        share: player.deaths ? round(deaths / player.deaths) : null,
      }));
      return {
        playerId: player.playerId,
        name: player.name,
        teams: [...player.teams],
        games: rateBlock(player.wins, player.games.size),
        pool: pool.slice(0, 15),
        signature,
        flexCount,
        coverage: {
          gamesWithFeed: feedGames,
          coveragePct: round(feedGames / player.games.size),
          confidence: confidenceFor(player.games.size),
        },
        combat: {
          kills: player.kills,
          deaths: player.deaths,
          killsPerGame: feedGames ? round(player.kills / feedGames) : null,
          deathsPerGame: feedGames ? round(player.deaths / feedGames) : null,
          objectiveParticipationPerGame: feedGames ? round(player.objectives / feedGames) : null,
        },
        items: itemIntel(player.items, feedGames),
        deathAttribution: {
          deaths: player.deaths,
          killedBy,
        },
        draftExposure: {
          gamesWithFeed: feedGames,
          gamesWithSignatureBanned: exposed,
          rate: feedGames ? round(exposed / feedGames) : null,
          label: "HEURISTIC",
        },
      };
    });

  const championMap = new Map();
  const ensureChampion = (name) => {
    if (!championMap.has(name)) championMap.set(name, { games: 0, wins: 0, picks: 0, bans: 0, kills: 0, deaths: 0 });
    return championMap.get(name);
  };
  for (const game of validGames) {
    const roster = rosterByGame.get(game.gameId);
    if (!roster) continue;
    for (const row of roster.values()) {
      const champion = ensureChampion(row.championName);
      champion.games += 1;
      if (game.winnerTeamId === row.teamId) champion.wins += 1;
    }
  }
  const deathMatrix = new Map();
  const synergy = new Map();
  const counters = new Map();
  for (const feed of feeds) {
    for (const game of feed.games) {
      if (!validGameIds.has(game.gameId)) continue;
      for (const pick of game.picks) ensureChampion(pick.champion).picks += 1;
      for (const ban of game.bans) ensureChampion(ban.champion).bans += 1;
      for (const kill of game.kills) {
        const killerChampion = championOf(game.gameId, kill.killer);
        const victimChampion = championOf(game.gameId, kill.victim);
        if (killerChampion) ensureChampion(killerChampion).kills += 1;
        if (victimChampion) ensureChampion(victimChampion).deaths += 1;
        if (killerChampion && victimChampion) incr(deathMatrix, `${victimChampion}|${killerChampion}`);
      }
    }
  }
  for (const game of validGames) {
    const roster = rosterByGame.get(game.gameId);
    if (!roster) continue;
    const champsByTeam = new Map(game.teams.map((teamId) => [teamId, []]));
    for (const row of roster.values()) {
      if (champsByTeam.has(row.teamId)) champsByTeam.get(row.teamId).push(row.championName);
    }
    for (const teamId of game.teams) {
      const own = [...new Set(champsByTeam.get(teamId))].sort();
      const won = game.winnerTeamId === teamId ? 1 : 0;
      for (let i = 0; i < own.length; i += 1) {
        for (let j = i + 1; j < own.length; j += 1) {
          const key = `${own[i]}|${own[j]}`;
          const current = synergy.get(key) || { total: 0, wins: 0 };
          current.total += 1;
          current.wins += won;
          synergy.set(key, current);
        }
      }
      for (const other of game.teams) {
        if (other === teamId) continue;
        for (const champion of own) {
          for (const opposing of new Set(champsByTeam.get(other))) {
            const key = `${champion}|${opposing}`;
            const current = counters.get(key) || { total: 0, wins: 0 };
            current.total += 1;
            current.wins += won;
            counters.set(key, current);
          }
        }
      }
    }
  }

  const championStats = [...championMap.entries()]
    .filter(([, value]) => value.games > 0 || value.picks > 0 || value.bans > 0)
    .sort((a, b) => b[1].games - a[1].games || a[0].localeCompare(b[0]))
    .map(([champion, value]) => ({
      champion,
      games: rateBlock(value.wins, value.games),
      picks: value.picks,
      bans: value.bans,
      kills: value.kills,
      deaths: value.deaths,
    }));

  const pairRows = (map, leftLabel, rightLabel, minimum) => [...map.entries()]
    .filter(([, value]) => value.total >= minimum)
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .slice(0, 80)
    .map(([key, value]) => {
      const [left, right] = key.split("|");
      return { [leftLabel]: left, [rightLabel]: right, ...rateBlock(value.wins, value.total), basis: "DERIVED" };
    });

  const patchMap = new Map();
  for (const game of validGames) incr(patchMap, game.patch);

  const feedGameIds = new Set(feeds.flatMap((feed) => feed.games.map((game) => game.gameId)));
  const knownGameIds = new Set(allGames.map((game) => game.gameId));
  const gameTelemetry = {
    lolRows: allGames.length,
    validFinishedSessionValid: validGames.length,
    excludedNotFinishedOrInvalid: allGames.length - validGames.length,
    feedGames: feedGameIds.size,
    feedGamesMatchedToGamesCsv: [...feedGameIds].filter((id) => knownGameIds.has(id)).length,
    feedGamesWithoutGamesCsv: [...feedGameIds].filter((id) => !knownGameIds.has(id)).length,
    finishedGamesWithFeed: validGames.filter((game) => feedByGame.has(game.gameId)).length,
    finishedGamesWithoutFeed: validGames.filter((game) => !feedByGame.has(game.gameId)).length,
    winnerAgreement: validGames.filter((game) => feedByGame.get(game.gameId)?.winner === game.winnerTeamId).length,
    winnerDisagreement: validGames.filter((game) => feedByGame.has(game.gameId) && feedByGame.get(game.gameId).winner && feedByGame.get(game.gameId).winner !== game.winnerTeamId).length,
    completeSeries: seriesList.length,
  };

  return {
    schemaVersion: INTEL_SCHEMA_VERSION,
    extractorVersion: EXTRACTOR_VERSION,
    generatedAt,
    labels: LABEL_LEGEND,
    gaps: GAPS,
    telemetry: {
      ...telemetry,
      games: gameTelemetry,
      rosterStatusCounts,
    },
    patches: [...patchMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([patch, games]) => ({ patch, games, basis: "MEASURED" })),
    teams,
    players,
    champions: championStats,
    deathMatrix: topEntries(deathMatrix, 300).map(([key, deaths]) => {
      const [victimChampion, killerChampion] = key.split("|");
      return { victimChampion, killerChampion, deaths, basis: "MEASURED" };
    }),
    matchups: {
      synergy: pairRows(synergy, "championA", "championB", POLICY_MIN_SAMPLE),
      counters: pairRows(counters, "champion", "opponentChampion", POLICY_MIN_SAMPLE),
    },
  };
}
