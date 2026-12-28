import { scoreForecastDetailed } from "./scoring.mjs";
import { calculateDraftState } from "./draftState.mjs";
import { DRAFT_SEQUENCE } from "./draftEngine.mjs";

const VALID_TYPES = new Set(["pick", "ban"]);

function normalized(value) {
  return String(value ?? "").trim().toLocaleLowerCase("en-US");
}

export function scoreForecast(actual, forecast) {
  const actionTypeMatch = normalized(actual.type) === normalized(forecast.type);
  const characterMatch = normalized(actual.character) === normalized(forecast.character);
  const actionTypePoints = actionTypeMatch ? 50 : 0;
  const characterPoints = characterMatch ? 50 : 0;

  return {
    actionTypeMatch,
    characterMatch,
    actionTypePoints,
    characterPoints,
    total: actionTypePoints + characterPoints,
  };
}

export function createSession(dataset, gameNumber, options = {}) {
  const game = dataset.games.find((candidate) => candidate.number === Number(gameNumber));
  if (!game) {
    throw new Error("Choose a game in this snapshot.");
  }

  const profiledTeamId = dataset.profile?.teamId ?? null;
  let coachTeamId;
  if (profiledTeamId && !dataset.teams.includes(profiledTeamId)) {
    throw new Error("Profiled opponent is not in the scenario teams.");
  }

  if (options?.coachTeamId) {
    coachTeamId = String(options.coachTeamId);
    if (!dataset.teams.includes(coachTeamId)) {
      throw new Error("Coach team is not present in this fixture.");
    }
    if (profiledTeamId && coachTeamId === profiledTeamId) {
      throw new Error("Coach team cannot be the profiled opponent.");
    }
  } else if (profiledTeamId) {
    coachTeamId = dataset.teams.find((teamId) => teamId !== profiledTeamId);
    if (!coachTeamId) {
      throw new Error("Profiled opponent is not in the scenario teams.");
    }
  } else {
    throw new Error("Dataset has no profiled opponent; cannot derive the coach team.");
  }

  const hiddenTeamId = dataset.teams.find((teamId) => teamId !== coachTeamId);
  if (!hiddenTeamId || (profiledTeamId && hiddenTeamId !== profiledTeamId)) {
    throw new Error("The hidden opponent must match the profile team.");
  }

  const session = {
    gameNumber: game.number,
    seriesId: dataset.seriesId,
    teams: [...dataset.teams],
    coachTeamId,
    hiddenTeamId,
    championRoles: dataset.championRoles ?? {},
    allGames: dataset.games,
    actions: game.actions,
    cursor: 0,
    events: [],
    attempts: [],
    lastReveal: null,
  };

  advancePastCoachActions(session);
  return session;
}

export function restoreSession(dataset, token) {
  if (typeof token !== "string" || token.length > 4096) {
    throw new Error("This draft run is invalid. Start a new run.");
  }

  let state;
  try {
    state = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
  } catch {
    throw new Error("This draft run is invalid. Start a new run.");
  }

  if (state?.version !== 2 || typeof state.coachTeamId !== "string" || !Array.isArray(state.forecasts)) {
    throw new Error("This draft run is invalid. Start a new run.");
  }

  const session = createSession(dataset, state.gameNumber, { coachTeamId: state.coachTeamId });
  const opponentTurns = session.actions.filter(
    (action) => action.drafterId !== session.coachTeamId,
  ).length;
  if (state.forecasts.length > opponentTurns) {
    throw new Error("This draft run is invalid. Start a new run.");
  }

  for (const forecast of state.forecasts) {
    submitForecast(session, forecast);
  }

  return session;
}

export function submitForecast(session, forecast) {
  if (session.cursor >= session.actions.length) {
    throw new Error("This draft run is already complete.");
  }

  const type = normalized(forecast?.type);
  const character = String(forecast?.character ?? "").trim();
  if (!VALID_TYPES.has(type) || !character) {
    throw new Error("Enter a pick or ban and a character before submitting.");
  }

  const actual = session.actions[session.cursor];
  if (actual.drafterId === session.coachTeamId) {
    throw new Error("The session state is invalid: the next action belongs to your side.");
  }

  const cleanForecast = { type, character };
  const cleanActual = { type: actual.type, character: actual.character };
  const score = scoreForecast(cleanActual, cleanForecast);
  const sequenceStep = DRAFT_SEQUENCE[session.cursor];
  const forecastSlot = sequenceStep ? sequenceStep.step + 1 : null;
  const detailed = scoreForecastDetailed(
    { ...cleanActual, slot: actual.slot },
    { ...cleanForecast, slot: forecastSlot },
    session.championRoles,
  );
  const attempt = {
    slot: actual.slot,
    forecast: cleanForecast,
    actual: cleanActual,
    score,
    detailed,
  };

  session.attempts.push(attempt);
  session.events.push({ slot: actual.slot, side: "opponent", ...cleanActual });
  session.lastReveal = attempt;
  session.cursor += 1;
  advancePastCoachActions(session);

  return toPublicSession(session);
}

export function toPublicSession(session) {
  const totalOpponentTurns = session.actions.filter(
    (action) => action.drafterId !== session.coachTeamId,
  ).length;
  const completed = session.attempts.length;
  const scoreTotal = session.attempts.reduce((sum, attempt) => sum + attempt.score.total, 0);
  const typePoints = session.attempts.reduce((sum, attempt) => sum + attempt.score.actionTypePoints, 0);
  const characterPoints = session.attempts.reduce(
    (sum, attempt) => sum + attempt.score.characterPoints,
    0,
  );
  const currentAction = session.actions[session.cursor];
  const draftState = calculateDraftState(session);
  const teamsWithVisiblePicks = new Set(session.actions
    .slice(0, session.cursor)
    .filter((action) => action.type === "pick")
    .map((action) => action.drafterId));
  draftState.teamItemsReady = session.teams.every((teamId) => teamsWithVisiblePicks.has(teamId));

  return {
    sessionId: Buffer.from(JSON.stringify({
      version: 2,
      gameNumber: session.gameNumber,
      coachTeamId: session.coachTeamId,
      forecasts: session.attempts.map((attempt) => attempt.forecast),
    })).toString("base64url"),
    seriesId: session.seriesId,
    gameNumber: session.gameNumber,
    teams: [...session.teams],
    coachTeamId: session.coachTeamId,
    hiddenTeamId: session.hiddenTeamId,
    opponentTurns: totalOpponentTurns,
    events: session.events.map((event) => ({ ...event })),
    attempts: session.attempts.map((attempt) => ({ ...attempt })),
    lastReveal: session.lastReveal ? { ...session.lastReveal } : null,
    draftState,
    turn: currentAction && currentAction.drafterId !== session.coachTeamId
      ? { slot: currentAction.slot }
      : null,
    finished: session.cursor >= session.actions.length,
    score: {
      value: completed ? Math.round(scoreTotal / completed) : null,
      completed,
      actionTypeAverage: completed ? Math.round(typePoints / completed) : null,
      characterAverage: completed ? Math.round(characterPoints / completed) : null,
    },
  };
}

function advancePastCoachActions(session) {
  while (session.cursor < session.actions.length) {
    const action = session.actions[session.cursor];
    if (action.drafterId !== session.coachTeamId) {
      break;
    }

    session.events.push({
      slot: action.slot,
      side: "you",
      type: action.type,
      character: action.character,
    });
    session.cursor += 1;
  }
}