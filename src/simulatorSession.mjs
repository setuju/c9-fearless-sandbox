import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { recommendItemsForChampion } from "./itemRecommender.mjs";
import { scoreCounterCandidate } from "./counterEngine.mjs";
import { buildPostDraftAnalysis } from "./draftAnalytics.mjs";
import {
  DRAFT_SEQUENCE,
  ROLES,
  getChampionAvailability,
  getAvailableChampions,
  getSimulatorPickProfiles,
  picksForSide,
} from "./draftEngine.mjs";

const require = createRequire(import.meta.url);
const defaultChampionCatalog = getSimulatorPickProfiles(require("./champion-roles.json").champions);
const defaultEnrichedFixture = require("./fixture-multi.json");
const SESSION_VERSION = 4;
const ACTION_CONTROLLERS = Object.freeze(["Manual Draftpick", "GameMaster", "Coach"]);
const DEFAULT_COACH_INTENT = Object.freeze({
  preferredEscort: "Auto",
  priorityLane: "Auto",
  playstyle: "Auto",
});

function normalizedIntentValue(field, value, fallback) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const text = String(value).trim();
  const normalized = text.toLocaleLowerCase("en-US");
  if (field === "preferredEscort") {
    if (normalized === "auto") return "Auto";
    if (normalized === "midfirst") return "MidFirst";
    if (normalized === "topfirst") return "TopFirst";
  } else if (field === "priorityLane") {
    const lane = text.toLocaleUpperCase("en-US");
    if (lane === "AUTO") return "Auto";
    if (["TOP", "JUNGLE", "MID", "BOT"].includes(lane)) return lane;
  } else {
    if (normalized === "auto") return "Auto";
    if (["early", "mid", "late"].includes(normalized)) return normalized;
  }
  throw sessionError("Choose valid coach intent preferences.");
}

function normalizeCoachIntent(intent, previous = DEFAULT_COACH_INTENT) {
  if (intent === undefined || intent === null) return { ...previous };
  if (typeof intent !== "object" || Array.isArray(intent)) {
    throw sessionError("Choose valid coach intent preferences.");
  }
  const current = { ...DEFAULT_COACH_INTENT, ...previous };
  return {
    preferredEscort: normalizedIntentValue("preferredEscort", intent.preferredEscort, current.preferredEscort),
    priorityLane: normalizedIntentValue("priorityLane", intent.priorityLane, current.priorityLane),
    playstyle: normalizedIntentValue("playstyle", intent.playstyle, current.playstyle),
  };
}

function normalizedMode(mode) {
  const value = String(mode ?? "gamemaster").toLocaleLowerCase("en-US").replace(/[^a-z]/g, "");
  if (["manual", "manualdraftpick"].includes(value)) return "manual";
  if (["gamemaster", "ai", "automatic"].includes(value)) return "gamemaster";
  throw sessionError("Choose GameMaster or Manual Draftpick mode.");
}

function normalizedFearlessMode(mode) {
  const value = String(mode ?? "hard").toLocaleLowerCase("en-US");
  if (value === "hard" || value === "soft") return value;
  throw sessionError("Choose Hard or Soft Fearless mode.");
}

function sessionError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizedName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function canonicalChampionName(championCatalog, name) {
  const normalized = normalizedName(name);
  return Object.keys(championCatalog).find((candidate) => normalizedName(candidate) === normalized) ?? null;
}

function normalizePreviousGames(previousGames, championCatalog) {
  if (previousGames === undefined || previousGames === null) return [];
  if (!Array.isArray(previousGames) || previousGames.length > 20) {
    throw sessionError("Fearless history must contain no more than 20 completed games.");
  }
  return previousGames.map((game) => {
    const sourcePicks = Array.isArray(game?.picks)
      ? game.picks
      : Array.isArray(game?.actions)
        ? game.actions.filter((action) => action?.type === "pick")
        : null;
    if (!sourcePicks) throw sessionError("Fearless history contains an invalid game.");
    const seenChampions = new Set();
    const picks = sourcePicks.map((pick) => {
      const champion = canonicalChampionName(championCatalog, pick?.champion ?? pick?.championName);
      if (!champion || !["blue", "red"].includes(pick?.side) || seenChampions.has(champion)) {
        throw sessionError("Fearless history contains an invalid or duplicate pick.");
      }
      seenChampions.add(champion);
      return { side: pick.side, champion };
    });
    return { picks };
  });
}

function tokenFor(session) {
  const state = {
    version: SESSION_VERSION,
    id: session.id,
    userSide: session.userSide,
    mode: session.mode,
    fearlessMode: session.fearlessMode,
    previousGames: session.previousGames,
    actions: session.actions,
    coachIntent: normalizeCoachIntent(session.coachIntent),
  };
  return Buffer.from(JSON.stringify(state)).toString("base64url");
}

function tokenState(session) {
  session.finished = session.cursor >= DRAFT_SEQUENCE.length;
  session.coachIntent = normalizeCoachIntent(session.coachIntent);
  session.fearlessMode = normalizedFearlessMode(session.fearlessMode);
  session.previousGames ??= [];
  session.gameMasterSide = session.mode === "gamemaster"
    ? session.userSide === "blue" ? "red" : "blue"
    : null;
  session.aiSide = session.gameMasterSide;
  session.turn = DRAFT_SEQUENCE[session.cursor] ?? null;
  session.blueBans = session.actions.filter((action) => action.type === "ban" && action.side === "blue");
  session.redBans = session.actions.filter((action) => action.type === "ban" && action.side === "red");
  session.bluePicks = picksForSide(session, "blue");
  session.redPicks = picksForSide(session, "red");
  session.sessionId = tokenFor(session);
  return session;
}

function validateTokenState(state, championCatalog) {
  if (![1, 2, 3, SESSION_VERSION].includes(state?.version) || typeof state.id !== "string"
    || !["blue", "red"].includes(state.userSide) || !Array.isArray(state.actions)
    || state.actions.length > DRAFT_SEQUENCE.length) {
    throw sessionError("Draft session is invalid or expired.");
  }
  if (state.version >= SESSION_VERSION && !Array.isArray(state.previousGames)) {
    throw sessionError("Draft session is invalid or expired.");
  }
  const previousGames = state.version >= SESSION_VERSION
    ? normalizePreviousGames(state.previousGames, championCatalog)
    : [];
  const fearlessMode = state.version >= SESSION_VERSION ? normalizedFearlessMode(state.fearlessMode) : "hard";
  const previousPickSides = new Map();
  for (const game of previousGames) {
    for (const pick of game.picks) {
      if (!previousPickSides.has(pick.champion)) previousPickSides.set(pick.champion, new Set());
      previousPickSides.get(pick.champion).add(pick.side);
    }
  }

  const pickedOrBanned = new Set();
  const occupiedRoles = { blue: new Set(), red: new Set() };
  const actions = [];
  for (let index = 0; index < state.actions.length; index += 1) {
    const action = state.actions[index];
    const step = DRAFT_SEQUENCE[index];
    const champion = canonicalChampionName(championCatalog, action?.champion);
    if (!step || action?.step !== index || action.side !== step.side || action.type !== step.action || !champion) {
      throw sessionError("Draft session contains an invalid sequence action.");
    }
    if (pickedOrBanned.has(champion)) throw sessionError("Draft session contains a duplicate champion.");
    pickedOrBanned.add(champion);
    const previousSides = previousPickSides.get(champion);
    if (previousSides && (fearlessMode === "hard" || previousSides.has(action.side))) {
      throw sessionError("Draft session contains a champion locked by Fearless history.");
    }
    let role = null;
    if (step.action === "pick") {
      if (!ROLES.includes(action.role) || occupiedRoles[action.side].has(action.role)) {
        throw sessionError("Draft session contains an invalid or duplicate role assignment.");
      }
      occupiedRoles[action.side].add(action.role);
      role = action.role;
    }
    if (action.controller !== undefined && !ACTION_CONTROLLERS.includes(action.controller)) {
      throw sessionError("Draft session contains an invalid sequence action.");
    }
    actions.push({
      step: index,
      side: step.side,
      type: step.action,
      champion,
      role,
      reason: typeof action.reason === "string" ? action.reason : null,
      controller: action.controller,
    });
  }

  return tokenState({
    id: state.id,
    userSide: state.userSide,
    mode: state.version === 1 ? "gamemaster" : normalizedMode(state.mode),
    fearlessMode,
    previousGames,
    actions,
    cursor: actions.length,
    coachIntent: normalizeCoachIntent(state.coachIntent),
  });
}

export function restoreSimulatorSession(sessionId, championCatalog = defaultChampionCatalog) {
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 20000) {
    throw sessionError("A valid draft sessionId is required.");
  }
  try {
    const state = JSON.parse(Buffer.from(sessionId, "base64url").toString("utf8"));
    const session = validateTokenState(state, championCatalog);
    if (state.version === SESSION_VERSION && session.sessionId !== sessionId) {
      throw sessionError("Draft session token is malformed.");
    }
    return session;
  } catch (error) {
    if (Number.isInteger(error.status)) throw error;
    throw sessionError("Draft session is invalid or expired.");
  }
}

function availableLaneOpponent(session, side, role) {
  const otherSide = side === "blue" ? "red" : "blue";
  return picksForSide(session, otherSide).find((pick) => pick.role === role)?.champion ?? null;
}

function tieBreakValue(candidate) {
  const components = candidate.score.components;
  return (components.comfort ?? 0) + (components.threatFit ?? 0) + (components.teamSynergy ?? 0);
}

function chooseBest(candidates) {
  if (!candidates.length) return null;
  const ranked = [...candidates].sort((left, right) => right.score.total - left.score.total
    || tieBreakValue(right) - tieBreakValue(left)
    || left.champion.localeCompare(right.champion, "en-US"));
  const competitive = ranked.slice(0, 3)
    .filter((candidate) => ranked[0].score.total - candidate.score.total <= 5);
  return competitive.sort((left, right) => tieBreakValue(right) - tieBreakValue(left)
    || right.score.total - left.score.total
    || left.champion.localeCompare(right.champion, "en-US"))[0];
}

function scoreCandidates({ session, side, role, championCatalog, itemCatalog }) {
  const allies = picksForSide(session, side).map((pick) => pick.champion);
  const enemies = picksForSide(session, side === "blue" ? "red" : "blue").map((pick) => pick.champion);
  const laneOpponentName = availableLaneOpponent(session, side, role);
  return getAvailableChampions(session, championCatalog, side).map((champion) => ({
    champion,
    score: scoreCounterCandidate({
      candidateName: champion,
      laneOpponentName,
      role,
      allyChampions: allies,
      enemyChampions: enemies,
      championCatalog,
      itemCatalog,
    }),
  }));
}

function chooseGameMasterAction(session, championCatalog, itemCatalog) {
  const step = DRAFT_SEQUENCE[session.cursor];
  const candidates = getAvailableChampions(session, championCatalog, step.side);
  if (!candidates.length) throw sessionError("No available champions remain for the GameMaster action.");

  if (step.action === "pick") {
    const scored = scoreCandidates({
      session,
      side: step.side,
      role: step.role,
      championCatalog,
      itemCatalog,
    });
    const roleFit = scored.filter((entry) => (championCatalog[entry.champion]?.roles ?? []).includes(step.role));
    const choice = chooseBest(roleFit.length ? roleFit : scored);
    return {
      champion: choice.champion,
      role: step.role,
      reason: choice.score.reasons.slice(0, 2).join(" "),
    };
  }

  const userSide = session.userSide;
  const lockedUserRoles = new Set(picksForSide(session, userSide).map((pick) => pick.role));
  const banCandidates = [];
  const lockedRoleCandidates = [];
  for (const champion of candidates) {
    const entry = championCatalog[champion] ?? {};
    const roles = (entry.roles ?? []).filter((role) => ROLES.includes(role));
    for (const role of roles.length ? roles : ["MID"]) {
      const candidate = {
        champion,
        role,
        score: scoreCounterCandidate({
          candidateName: champion,
          laneOpponentName: availableLaneOpponent(session, userSide, role),
          role,
          allyChampions: picksForSide(session, userSide).map((pick) => pick.champion),
          enemyChampions: picksForSide(session, step.side).map((pick) => pick.champion),
          championCatalog,
          itemCatalog,
        }),
      };
      if (step.phase === "ban2" && lockedUserRoles.has(role)) lockedRoleCandidates.push(candidate);
      else banCandidates.push(candidate);
    }
  }
  const choice = chooseBest(banCandidates.length ? banCandidates : lockedRoleCandidates);
  return {
    champion: choice.champion,
    role: null,
    reason: `Denied a high-scoring ${choice.role} option from the opposing draft pool (${Math.round(choice.score.total)} counter-fit).`,
  };
}

function recordAction(session, step, champion, role, reason = null) {
  session.actions.push({
    step: step.step,
    side: step.side,
    type: step.action,
    champion,
    role,
    reason,
    controller: session.mode === "manual"
      ? "Manual Draftpick"
      : step.side === session.gameMasterSide ? "GameMaster" : "Coach",
  });
  session.cursor += 1;
  tokenState(session);
}

export function resolveGameMasterTurns(session, championCatalog = defaultChampionCatalog, itemCatalog = {}) {
  tokenState(session);
  while (session.mode === "gamemaster" && session.turn && session.turn.side === session.gameMasterSide) {
    const step = session.turn;
    const choice = chooseGameMasterAction(session, championCatalog, itemCatalog);
    recordAction(session, step, choice.champion, choice.role, choice.reason);
  }
  return tokenState(session);
}

export const resolveAiTurns = resolveGameMasterTurns;

export function createSimulatorSession(options = {}) {
  const userSide = options.userSide ?? "blue";
  if (!["blue", "red"].includes(userSide)) throw sessionError("Choose blue or red as your side.");
  const mode = normalizedMode(options.mode);
  const championCatalog = options.championCatalog ?? defaultChampionCatalog;
  const session = tokenState({
    id: randomUUID(),
    userSide,
    mode,
    fearlessMode: normalizedFearlessMode(options.fearlessMode),
    previousGames: normalizePreviousGames(options.previousGames, championCatalog),
    coachIntent: normalizeCoachIntent(options.coachIntent),
    actions: [],
    cursor: 0,
  });
  return resolveGameMasterTurns(session, championCatalog, options.itemCatalog ?? {});
}

function applyRoleChange(session, action, championCatalog) {
  const champion = canonicalChampionName(championCatalog, action.championName);
  const role = String(action.role ?? "").toLocaleUpperCase("en-US");
  if (!champion || !ROLES.includes(role)) throw sessionError("Choose a known champion and valid role.");
  const side = session.mode === "manual" ? action.side ?? session.turn?.side ?? session.userSide : session.userSide;
  if (!["blue", "red"].includes(side)) throw sessionError("Choose blue or red as the role's side.");
  const pick = session.actions.find((entry) => entry.type === "pick"
    && entry.side === side && entry.champion === champion);
  if (!pick) throw sessionError("Only your own locked picks can be reassigned.");
  const occupied = session.actions.find((entry) => entry !== pick && entry.type === "pick"
    && entry.side === side && entry.role === role);
  if (occupied) occupied.role = pick.role;
  pick.role = role;
}

export function applySimulatorAction(session, action = {}, options = {}) {
  const championCatalog = options.championCatalog ?? defaultChampionCatalog;
  const itemCatalog = options.itemCatalog ?? {};
  const hasIntentUpdate = Object.hasOwn(action, "coachIntent");
  const updatedIntent = hasIntentUpdate
    ? normalizeCoachIntent(action.coachIntent, session.coachIntent)
    : normalizeCoachIntent(session.coachIntent);
  if (action.actionType === "intent") {
    session.coachIntent = updatedIntent;
    return resolveGameMasterTurns(session, championCatalog, itemCatalog);
  }
  if (action.actionType === "role") {
    applyRoleChange(session, action, championCatalog);
    session.coachIntent = updatedIntent;
    return resolveGameMasterTurns(session, championCatalog, itemCatalog);
  }

  const step = DRAFT_SEQUENCE[session.cursor];
  if (!step) throw sessionError("This draft is already complete.");
  if (session.mode === "gamemaster" && step.side !== session.userSide) {
    throw sessionError("Wait for GameMaster to complete its turn.");
  }
  if (action.side && action.side !== step.side) {
    throw sessionError(`This action is out of turn; ${step.side} acts next.`);
  }
  if (action.actionType !== step.action) throw sessionError(`This turn requires a ${step.action}.`);

  const champion = canonicalChampionName(championCatalog, action.championName);
  if (!champion) throw sessionError("Choose a champion from the available catalog.");
  const lock = getChampionAvailability(session, championCatalog)[step.side]?.[champion];
  if (!lock?.available) {
    throw sessionError(`${champion} is unavailable (${lock?.lockReason ?? "pick"}).`);
  }

  let role = null;
  if (step.action === "pick") {
    role = String(action.role ?? step.role).toLocaleUpperCase("en-US");
    if (!ROLES.includes(role)) throw sessionError("Choose a valid role for this pick.");
    if (session.actions.some((entry) => entry.type === "pick" && entry.side === step.side && entry.role === role)) {
      throw sessionError(`Your ${role} role is already filled.`);
    }
  }

  session.coachIntent = updatedIntent;
  recordAction(session, step, champion, role);
  return resolveGameMasterTurns(session, championCatalog, itemCatalog);
}

function recommendationsForPick(session, pick, championCatalog, itemCatalog) {
  const allies = picksForSide(session, pick.side)
    .filter((entry) => entry.champion !== pick.champion)
    .map((entry) => entry.champion);
  const enemies = picksForSide(session, pick.side === "blue" ? "red" : "blue");
  const laneOpponent = enemies.find((entry) => entry.role === pick.role)?.champion ?? null;
  const recommendation = recommendItemsForChampion({
    championName: pick.champion,
    role: pick.role,
    laneOpponentName: laneOpponent,
    allyChampions: allies,
    enemyChampions: enemies.map((entry) => entry.champion),
    championCatalog,
    itemCatalog,
  });
  return { ...pick, laneOpponent, items: recommendation };
}

export function toPublicSimulatorSession(session, championCatalog = defaultChampionCatalog, itemCatalog = {}) {
  const current = tokenState(session);
  return {
    sessionId: current.sessionId,
    cursor: current.cursor,
    sequence: DRAFT_SEQUENCE,
    userSide: current.userSide,
    mode: current.mode,
    fearlessMode: current.fearlessMode,
    previousGameCount: current.previousGames.length,
    coachIntent: { ...current.coachIntent },
    modeLabel: current.mode === "manual" ? "Manual Draftpick" : "GameMaster",
    partnerLabel: current.mode === "manual" ? "Manual Draftpick" : "GameMaster",
    gameMasterSide: current.gameMasterSide,
    blueBans: current.blueBans.map((action) => ({ ...action })),
    redBans: current.redBans.map((action) => ({ ...action })),
    bluePicks: current.bluePicks.map((pick) => recommendationsForPick(current, pick, championCatalog, itemCatalog)),
    redPicks: current.redPicks.map((pick) => recommendationsForPick(current, pick, championCatalog, itemCatalog)),
    actions: current.actions.map((action) => ({ ...action })),
    turn: current.turn ? {
      ...current.turn,
      isUserTurn: current.mode === "manual" || current.turn.side === current.userSide,
      actorLabel: current.mode === "manual"
        ? "Manual Draftpick"
        : current.turn.side === current.gameMasterSide ? "GameMaster" : "Coach",
    } : null,
    lastAction: current.actions.length ? { ...current.actions.at(-1) } : null,
    finished: current.finished,
    postDraftAnalysis: buildPostDraftAnalysis(current, championCatalog, itemCatalog, {
      itemCatalogAvailable: Object.keys(itemCatalog ?? {}).length > 0,
      enrichedFixture: defaultEnrichedFixture,
      opponentTeamId: defaultEnrichedFixture.profile?.teamId ?? null,
    }),
    availabilityBySide: getChampionAvailability(current, championCatalog),
    availableChampions: getAvailableChampions(current, championCatalog, current.turn?.side ?? current.userSide),
    limits: {
      comfort: "0.5 neutral baseline; player-level/high-elo pick-rate data is unavailable.",
      itemWinRates: "not available from this fixture",
      playerPurchasePatterns: "not available from this fixture",
    },
  };
}