import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { recommendItemsForChampion } from "./itemRecommender.mjs";
import { scoreCounterCandidate } from "./counterEngine.mjs";
import {
  DRAFT_SEQUENCE,
  ROLES,
  getAvailableChampions,
  getSimulatorPickProfiles,
  picksForSide,
} from "./draftEngine.mjs";

const require = createRequire(import.meta.url);
const defaultChampionCatalog = getSimulatorPickProfiles(require("./champion-roles.json").champions);
const SESSION_VERSION = 1;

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

function tokenFor(session) {
  const state = {
    version: SESSION_VERSION,
    id: session.id,
    userSide: session.userSide,
    actions: session.actions,
  };
  return Buffer.from(JSON.stringify(state)).toString("base64url");
}

function tokenState(session) {
  session.finished = session.cursor >= DRAFT_SEQUENCE.length;
  session.aiSide = session.userSide === "blue" ? "red" : "blue";
  session.turn = DRAFT_SEQUENCE[session.cursor] ?? null;
  session.blueBans = session.actions.filter((action) => action.type === "ban" && action.side === "blue");
  session.redBans = session.actions.filter((action) => action.type === "ban" && action.side === "red");
  session.bluePicks = picksForSide(session, "blue");
  session.redPicks = picksForSide(session, "red");
  session.sessionId = tokenFor(session);
  return session;
}

function validateTokenState(state, championCatalog) {
  if (state?.version !== SESSION_VERSION || typeof state.id !== "string"
    || !["blue", "red"].includes(state.userSide) || !Array.isArray(state.actions)
    || state.actions.length > DRAFT_SEQUENCE.length) {
    throw sessionError("Draft session is invalid or expired.");
  }

  const pickedOrBanned = new Set();
  const occupiedRoles = { blue: new Set(), red: new Set() };
  for (let index = 0; index < state.actions.length; index += 1) {
    const action = state.actions[index];
    const step = DRAFT_SEQUENCE[index];
    const champion = canonicalChampionName(championCatalog, action.champion);
    if (!step || action.step !== index || action.side !== step.side || action.type !== step.action || !champion) {
      throw sessionError("Draft session contains an invalid sequence action.");
    }
    if (pickedOrBanned.has(champion)) throw sessionError("Draft session contains a duplicate champion.");
    pickedOrBanned.add(champion);
    action.champion = champion;
    if (step.action === "pick") {
      if (!ROLES.includes(action.role) || occupiedRoles[action.side].has(action.role)) {
        throw sessionError("Draft session contains an invalid or duplicate role assignment.");
      }
      occupiedRoles[action.side].add(action.role);
    } else {
      action.role = null;
    }
  }

  return tokenState({
    id: state.id,
    userSide: state.userSide,
    aiSide: state.userSide === "blue" ? "red" : "blue",
    actions: state.actions,
    cursor: state.actions.length,
  });
}

export function restoreSimulatorSession(sessionId, championCatalog = defaultChampionCatalog) {
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 20000) {
    throw sessionError("A valid draft sessionId is required.");
  }
  try {
    const state = JSON.parse(Buffer.from(sessionId, "base64url").toString("utf8"));
    const session = validateTokenState(state, championCatalog);
    if (session.sessionId !== sessionId) throw sessionError("Draft session token is malformed.");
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

function chooseBest(candidates) {
  if (!candidates.length) return null;
  const ranked = [...candidates].sort((left, right) => right.score.total - left.score.total
    || right.score.components.comfort - left.score.components.comfort
    || left.champion.localeCompare(right.champion, "en-US"));
  const competitive = ranked.slice(0, 3)
    .filter((candidate) => ranked[0].score.total - candidate.score.total <= 5);
  return competitive.sort((left, right) => right.score.components.comfort - left.score.components.comfort
    || right.score.total - left.score.total
    || left.champion.localeCompare(right.champion, "en-US"))[0];
}

function scoreCandidates({ session, side, role, championCatalog, itemCatalog }) {
  const allies = picksForSide(session, side).map((pick) => pick.champion);
  const enemies = picksForSide(session, side === "blue" ? "red" : "blue").map((pick) => pick.champion);
  const laneOpponentName = availableLaneOpponent(session, side, role);
  return getAvailableChampions(session, championCatalog).map((champion) => ({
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

function chooseAiAction(session, championCatalog, itemCatalog) {
  const step = DRAFT_SEQUENCE[session.cursor];
  const candidates = getAvailableChampions(session, championCatalog);
  if (!candidates.length) throw sessionError("No available champions remain for the AI action.");

  if (step.action === "pick") {
    const choice = chooseBest(scoreCandidates({
      session,
      side: step.side,
      role: step.role,
      championCatalog,
      itemCatalog,
    }));
    return {
      champion: choice.champion,
      role: step.role,
      reason: choice.score.reasons.slice(0, 2).join(" "),
    };
  }

  const userSide = session.userSide;
  const banCandidates = [];
  for (const champion of candidates) {
    const entry = championCatalog[champion] ?? {};
    const roles = (entry.roles ?? []).filter((role) => ROLES.includes(role));
    for (const role of roles.length ? roles : ["MID"]) {
      banCandidates.push({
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
      });
    }
  }
  const choice = chooseBest(banCandidates);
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
  });
  session.cursor += 1;
  tokenState(session);
}

export function resolveAiTurns(session, championCatalog = defaultChampionCatalog, itemCatalog = {}) {
  tokenState(session);
  while (session.turn && session.turn.side === session.aiSide) {
    const step = session.turn;
    const choice = chooseAiAction(session, championCatalog, itemCatalog);
    recordAction(session, step, choice.champion, choice.role, choice.reason);
  }
  return tokenState(session);
}

export function createSimulatorSession(options = {}) {
  const userSide = options.userSide ?? "blue";
  if (!["blue", "red"].includes(userSide)) throw sessionError("Choose blue or red as your side.");
  const championCatalog = options.championCatalog ?? defaultChampionCatalog;
  const session = tokenState({
    id: randomUUID(),
    userSide,
    aiSide: userSide === "blue" ? "red" : "blue",
    actions: [],
    cursor: 0,
  });
  return resolveAiTurns(session, championCatalog, options.itemCatalog ?? {});
}

function applyRoleChange(session, action, championCatalog) {
  const champion = canonicalChampionName(championCatalog, action.championName);
  const role = String(action.role ?? "").toLocaleUpperCase("en-US");
  if (!champion || !ROLES.includes(role)) throw sessionError("Choose a known champion and valid role.");
  const pick = session.actions.find((entry) => entry.type === "pick"
    && entry.side === session.userSide && entry.champion === champion);
  if (!pick) throw sessionError("Only your own locked picks can be reassigned.");
  const occupied = session.actions.find((entry) => entry !== pick && entry.type === "pick"
    && entry.side === session.userSide && entry.role === role);
  if (occupied) occupied.role = pick.role;
  pick.role = role;
}

export function applySimulatorAction(session, action = {}, options = {}) {
  const championCatalog = options.championCatalog ?? defaultChampionCatalog;
  const itemCatalog = options.itemCatalog ?? {};
  if (action.actionType === "role") {
    applyRoleChange(session, action, championCatalog);
    return resolveAiTurns(session, championCatalog, itemCatalog);
  }

  const step = DRAFT_SEQUENCE[session.cursor];
  if (!step) throw sessionError("This draft is already complete.");
  if (step.side !== session.userSide) throw sessionError("Wait for the AI to complete its turn.");
  if (action.actionType !== step.action) throw sessionError(`This turn requires a ${step.action}.`);

  const champion = canonicalChampionName(championCatalog, action.championName);
  if (!champion) throw sessionError("Choose a champion from the available catalog.");
  if (session.actions.some((entry) => entry.champion === champion)) {
    throw sessionError(`${champion} is unavailable because it is already banned or picked.`);
  }

  let role = null;
  if (step.action === "pick") {
    role = String(action.role ?? step.role).toLocaleUpperCase("en-US");
    if (!ROLES.includes(role)) throw sessionError("Choose a valid role for this pick.");
    if (session.actions.some((entry) => entry.type === "pick" && entry.side === step.side && entry.role === role)) {
      throw sessionError(`Your ${role} role is already filled.`);
    }
  }

  recordAction(session, step, champion, role);
  return resolveAiTurns(session, championCatalog, itemCatalog);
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
    aiSide: current.aiSide,
    blueBans: current.blueBans.map((action) => ({ ...action })),
    redBans: current.redBans.map((action) => ({ ...action })),
    bluePicks: current.bluePicks.map((pick) => recommendationsForPick(current, pick, championCatalog, itemCatalog)),
    redPicks: current.redPicks.map((pick) => recommendationsForPick(current, pick, championCatalog, itemCatalog)),
    actions: current.actions.map((action) => ({ ...action })),
    turn: current.turn ? { ...current.turn, isUserTurn: current.turn.side === current.userSide } : null,
    lastAction: current.actions.length ? { ...current.actions.at(-1) } : null,
    finished: current.finished,
    availableChampions: getAvailableChampions(current, championCatalog),
    limits: {
      comfort: "0.5 neutral baseline; player-level/high-elo pick-rate data is unavailable.",
      itemWinRates: "not available from this fixture",
      playerPurchasePatterns: "not available from this fixture",
    },
  };
}