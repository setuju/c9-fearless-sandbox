import { getChampionAsset } from "./champions.mjs";
import { getChampionRecommendedItemIds, ITEM_DATA_LIMITATIONS } from "./items.mjs";
import { recommendItemsForChampion } from "./itemRecommender.mjs";

const ROLES = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];
const BLUE_SLOTS = new Set([1, 3, 5, 7, 10, 11, 14, 16, 18, 19]);
const SCENARIO_TEAM_NAMES = Object.freeze({ "47370": "Team Vitality" });

function normalizedName(name) {
  const normalized = String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
  return normalized === "mundo" ? "drmundo" : normalized;
}

function roleEntry(championRoles, name) {
  const key = normalizedName(name);
  return Object.entries(championRoles ?? {}).find(([champion]) => normalizedName(champion) === key)?.[1] ?? {};
}

function sideForAction(action) {
  if (["blue", "red"].includes(action.side)) return action.side;
  return BLUE_SLOTS.has(Number(action.slot)) ? "blue" : "red";
}

function createRoleMap() {
  return Object.fromEntries(ROLES.map((role) => [role, null]));
}

function teamForAction(action, session) {
  if (action.drafterId === session.coachTeamId) return "coach";
  if (action.drafterId === session.hiddenTeamId) return "opponent";
  return null;
}

function assignRoles(entries, championRoles) {
  const candidatesFor = entries.map(({ action }) => (roleEntry(championRoles, action.character).roles ?? [])
    .filter((role) => ROLES.includes(role)));
  const order = entries.map((_, index) => index)
    .sort((left, right) => candidatesFor[left].length - candidatesFor[right].length || left - right);
  const roleOwner = new Map();
  const assignment = new Map();

  function augment(index, visited) {
    for (const role of candidatesFor[index]) {
      if (visited.has(role)) continue;
      visited.add(role);
      const owner = roleOwner.get(role);
      if (owner === undefined || augment(owner, visited)) {
        roleOwner.set(role, index);
        assignment.set(index, role);
        return true;
      }
    }
    return false;
  }

  for (const index of order) augment(index, new Set());
  return assignment;
}

function assignVisiblePicks(session) {
  const picks = { coach: createRoleMap(), opponent: createRoleMap() };
  const visiblePicks = session.actions.slice(0, session.cursor)
    .filter((action) => action.type === "pick")
    .sort((left, right) => left.slot - right.slot);

  for (const side of ["coach", "opponent"]) {
    const entries = visiblePicks
      .filter((action) => teamForAction(action, session) === side)
      .map((action) => ({ action }));
    const assignment = assignRoles(entries, session.championRoles);
    entries.forEach(({ action }, index) => {
      const role = assignment.get(index);
      if (role) picks[side][role] = { champion: action.character, side: sideForAction(action), slot: action.slot };
    });
  }

  return picks;
}

async function championIcon(name) {
  try {
    return (await getChampionAsset(name))?.squareIconUrl ?? null;
  } catch {
    return null;
  }
}

async function buildRoleRow({ role, ownPicks, enemyPicks, team, session, itemData }) {
  const selected = ownPicks[role];
  if (!selected) return { role, champion: null, status: "awaiting-pick" };

  const laneOpponent = enemyPicks[role]?.champion ?? null;
  const allies = Object.values(ownPicks)
    .filter((pick) => pick && pick.champion !== selected.champion)
    .map((pick) => pick.champion);
  const enemies = Object.values(enemyPicks).filter(Boolean).map((pick) => pick.champion);
  const recommendation = recommendItemsForChampion({
    championName: selected.champion,
    role,
    laneOpponentName: laneOpponent,
    allyChampions: allies,
    enemyChampions: enemies,
    currentInventory: [],
    championCatalog: session.championRoles,
    itemCatalog: itemData.items,
    riotRecommendedItems: await getChampionRecommendedItemIds(selected.champion),
  });

  return {
    ...recommendation,
    role,
    champion: selected.champion,
    iconUrl: await championIcon(selected.champion),
    laneOpponent,
    status: "ready",
    team,
    visibleAllyCount: allies.length,
    visibleEnemyCount: enemies.length,
  };
}

export async function buildTeamItems(dataset, session, itemData, options = {}) {
  const picks = assignVisiblePicks(session);
  const coachHasPick = Object.values(picks.coach).some(Boolean);
  const opponentHasPick = Object.values(picks.opponent).some(Boolean);
  const [coachRoles, opponentRoles] = await Promise.all([
    Promise.all(ROLES.map((role) => buildRoleRow({
      role,
      ownPicks: picks.coach,
      enemyPicks: picks.opponent,
      team: "coach",
      session,
      itemData,
    }))),
    Promise.all(ROLES.map((role) => buildRoleRow({
      role,
      ownPicks: picks.opponent,
      enemyPicks: picks.coach,
      team: "opponent",
      session,
      itemData,
    }))),
  ]);

  const profileName = dataset.profile?.teamName ?? "Profiled opponent";
  return {
    coach: {
      teamName: SCENARIO_TEAM_NAMES[session.coachTeamId] ?? "Your team",
      teamId: session.coachTeamId,
      roles: coachRoles,
    },
    opponent: {
      teamName: profileName,
      teamId: session.hiddenTeamId,
      revealed: options.revealed ?? true,
      roles: opponentRoles,
    },
    teamItemsReady: coachHasPick && opponentHasPick,
    itemCatalogAvailable: itemData.itemCatalogAvailable,
    version: itemData.version,
    dataLimitations: { ...ITEM_DATA_LIMITATIONS },
    note: "Only already revealed draft picks are used; item win rates and player-level purchase patterns are not available from this fixture.",
  };
}