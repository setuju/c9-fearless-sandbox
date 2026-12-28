const ROLES = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];
const BLUE_SLOTS = new Set([1, 3, 5, 7, 10, 11, 14, 16, 18, 19]);
const PHYSICAL_ASSASSINS = new Set(["Qiyana", "Zed", "Talon", "Naafiri", "Kha'Zix", "Rengar"]);

function normalized(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function sideForAction(action) {
  if (action.side === "blue" || action.side === "red") return action.side;
  return BLUE_SLOTS.has(Number(action.slot)) ? "blue" : "red";
}

function roleEntry(championRoles, character) {
  const key = normalized(character);
  return Object.entries(championRoles).find(([name]) => normalized(name) === key)?.[1] ?? {};
}

function visibleActions(session) {
  return session.actions.slice(0, session.cursor);
}

function makeCounts() {
  return { blue: 0, red: 0 };
}

export function calculateDraftState(session) {
  const gameHistory = session.allGames ?? [];
  const previousGames = gameHistory.filter((game) => game.number < session.gameNumber);
  const currentActions = visibleActions(session);
  const unavailableNames = new Map();
  const visiblePicks = [];

  const markUnavailable = (character) => {
    const key = normalized(character);
    if (key) {
      unavailableNames.set(key, String(character));
    }
  };

  for (const game of previousGames) {
    for (const action of game.actions) {
      if (action.type === "pick") markUnavailable(action.character);
    }
  }
  for (const action of currentActions) {
    if (action.type === "pick") {
      markUnavailable(action.character);
      visiblePicks.push(action);
    } else if (action.type === "ban") {
      markUnavailable(action.character);
    }
  }

  const championRoles = session.championRoles ?? {};
  const isAvailable = Object.fromEntries([...unavailableNames.values()]
    .sort((left, right) => left.localeCompare(right, "en-US"))
    .map((name) => [name, false]));

  const remainingPicks = makeCounts();
  const remainingBans = makeCounts();
  for (const action of session.actions) {
    const side = sideForAction(action);
    const target = action.type === "pick" ? remainingPicks : remainingBans;
    target[side] += 1;
  }
  for (const action of currentActions) {
    const side = sideForAction(action);
    const target = action.type === "pick" ? remainingPicks : remainingBans;
    target[side] = Math.max(0, target[side] - 1);
  }

  const roleFilled = {
    blue: Object.fromEntries(ROLES.map((role) => [role, false])),
    red: Object.fromEntries(ROLES.map((role) => [role, false])),
  };
  const composition = {
    blue: { apRatio: 0, adRatio: 0, frontlineCount: 0, engageCount: 0 },
    red: { apRatio: 0, adRatio: 0, frontlineCount: 0, engageCount: 0 },
  };
  const damageCounts = { blue: { ap: 0, ad: 0 }, red: { ap: 0, ad: 0 } };

  for (const action of visiblePicks) {
    const side = sideForAction(action);
    const entry = roleEntry(championRoles, action.character);
    const roles = entry.roles ?? [];
    if (roles.length === 1 && ROLES.includes(roles[0])) roleFilled[side][roles[0]] = true;

    const archetypes = entry.archetypes ?? [];
    if (archetypes.some((tag) => tag === "TANK" || tag === "BRUISER")) {
      composition[side].frontlineCount += 1;
    }
    if (archetypes.includes("ENGAGE")) composition[side].engageCount += 1;
    if (entry.damageType === "AP") {
      damageCounts[side].ap += 1;
    } else if (entry.damageType === "AD") {
      damageCounts[side].ad += 1;
    } else if (entry.damageType === "HYBRID") {
      damageCounts[side].ap += 0.5;
      damageCounts[side].ad += 0.5;
    } else {
      if (archetypes.some((tag) => tag.includes("MAGE"))) damageCounts[side].ap += 1;
      if (archetypes.includes("MARKSMAN") || PHYSICAL_ASSASSINS.has(action.character)) {
        damageCounts[side].ad += 1;
      }
    }
  }

  for (const side of ["blue", "red"]) {
    const total = damageCounts[side].ap + damageCounts[side].ad;
    composition[side].apRatio = total ? Number((damageCounts[side].ap / total).toFixed(3)) : 0;
    composition[side].adRatio = total ? Number((damageCounts[side].ad / total).toFixed(3)) : 0;
  }

  return {
    isAvailable,
    remainingPicks,
    remainingBans,
    roleFilled,
    composition,
  };
}