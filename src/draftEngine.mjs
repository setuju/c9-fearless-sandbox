export const ROLES = Object.freeze(["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]);

export const SIMULATOR_PICK_POOL = Object.freeze([
  "K'Sante", "Gnar", "Jax", "Renekton", "Rumble", "Aatrox", "Camille", "Fiora", "Gwen", "Ornn", "Poppy", "Malphite",
  "Vi", "Nocturne", "Lee Sin", "Sejuani", "Nidalee", "Lillia", "Xin Zhao", "Wukong", "Viego", "Maokai", "Ivern", "Skarner",
  "Ahri", "Galio", "Azir", "Orianna", "Sylas", "Hwei", "Yone", "Akali", "Syndra", "Viktor", "LeBlanc", "Taliyah",
  "Jinx", "Aphelios", "Xayah", "Kai'Sa", "Caitlyn", "Ezreal", "Varus", "Ashe", "Zeri", "Smolder", "Tristana", "Jhin",
  "Zyra", "Rakan", "Nautilus", "Leona", "Renata Glasc", "Lulu", "Nami", "Milio", "Rell", "Alistar", "Bard", "Thresh",
]);

export function getSimulatorPickProfiles(championCatalog = {}) {
  return Object.fromEntries(SIMULATOR_PICK_POOL
    .filter((name) => championCatalog[name])
    .map((name) => [name, championCatalog[name]]));
}

export const DRAFT_SEQUENCE = Object.freeze([
  { step: 0, action: "ban", side: "blue", phase: "ban1" },
  { step: 1, action: "ban", side: "red", phase: "ban1" },
  { step: 2, action: "ban", side: "blue", phase: "ban1" },
  { step: 3, action: "ban", side: "red", phase: "ban1" },
  { step: 4, action: "ban", side: "blue", phase: "ban1" },
  { step: 5, action: "ban", side: "red", phase: "ban1" },
  { step: 6, action: "pick", side: "blue", phase: "pick1", role: "TOP" },
  { step: 7, action: "pick", side: "red", phase: "pick1", role: "JUNGLE" },
  { step: 8, action: "pick", side: "red", phase: "pick1", role: "MID" },
  { step: 9, action: "pick", side: "blue", phase: "pick1", role: "BOT" },
  { step: 10, action: "pick", side: "blue", phase: "pick1", role: "SUPPORT" },
  { step: 11, action: "pick", side: "red", phase: "pick1", role: "BOT" },
  { step: 12, action: "ban", side: "red", phase: "ban2" },
  { step: 13, action: "ban", side: "blue", phase: "ban2" },
  { step: 14, action: "ban", side: "red", phase: "ban2" },
  { step: 15, action: "ban", side: "blue", phase: "ban2" },
  { step: 16, action: "pick", side: "red", phase: "pick2", role: "TOP" },
  { step: 17, action: "pick", side: "blue", phase: "pick2", role: "JUNGLE" },
  { step: 18, action: "pick", side: "blue", phase: "pick2", role: "MID" },
  { step: 19, action: "pick", side: "red", phase: "pick2", role: "SUPPORT" },
].map((step) => Object.freeze(step)));

export function getUnavailableChampions(session) {
  return new Set((session.actions ?? []).map((action) => action.champion));
}

export function getChampionAvailability(session, championCatalog = {}) {
  const currentLocks = new Map((session.actions ?? []).map((action) => [
    action.champion,
    action.type === "ban" ? "ban" : "pick",
  ]));
  const previousPickSides = new Map();
  for (const game of session.previousGames ?? []) {
    for (const pick of game.picks ?? []) {
      if (!previousPickSides.has(pick.champion)) previousPickSides.set(pick.champion, new Set());
      previousPickSides.get(pick.champion).add(pick.side);
    }
  }

  return Object.fromEntries(["blue", "red"].map((side) => [side, Object.fromEntries(
    Object.keys(championCatalog).map((champion) => {
      const currentReason = currentLocks.get(champion);
      const previousSides = previousPickSides.get(champion);
      const lockReason = currentReason
        ?? (session.fearlessMode === "hard" && previousSides?.size ? "fearless-hard" : null)
        ?? (session.fearlessMode === "soft" && previousSides?.has(side) ? "fearless-soft" : null);
      return [champion, { available: lockReason === null, lockReason }];
    }),
  )]));
}

export function getAvailableChampions(session, championCatalog = {}, side = session.turn?.side ?? session.userSide ?? "blue") {
  const availability = getChampionAvailability(session, championCatalog)[side] ?? {};
  return Object.keys(championCatalog)
    .filter((name) => availability[name]?.available)
    .sort((left, right) => left.localeCompare(right, "en-US"));
}

export function picksForSide(session, side) {
  return (session.actions ?? [])
    .filter((action) => action.type === "pick" && action.side === side)
    .map((action) => ({ ...action }));
}