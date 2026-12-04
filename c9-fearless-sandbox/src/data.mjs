import { readFile } from "node:fs/promises";

export async function loadDataset(path) {
  const contents = await readFile(path, "utf8");
  return normalizeDataset(JSON.parse(contents));
}

export function normalizeDataset(source) {
  if (!source || !Array.isArray(source.teams) || !Array.isArray(source.games)) {
    throw new Error("Snapshot must contain teams and games arrays.");
  }

  const teamIds = source.teams.map((team) => String(team?.id ?? ""));
  if (teamIds.length !== 2 || teamIds.some((id) => !id) || new Set(teamIds).size !== 2) {
    throw new Error("Snapshot must identify exactly two distinct teams.");
  }

  const games = source.games
    .map((game) => {
      const number = Number(game?.sequenceNumber);
      if (!Number.isInteger(number) || number < 1 || !Array.isArray(game?.draftActions)) {
        throw new Error("Each game must have a positive sequence number and draftActions array.");
      }

      const actions = game.draftActions
        .map((action) => {
          const slot = Number(action?.sequenceNumber);
          const type = String(action?.type ?? "").toLowerCase();
          const drafterId = String(action?.drafter?.id ?? "");
          const character = String(action?.draftable?.name ?? "").trim();

          if (!Number.isInteger(slot) || slot < 1 || !["pick", "ban"].includes(type)) {
            throw new Error(`Game ${number} contains an invalid draft action.`);
          }
          if (!teamIds.includes(drafterId) || !character) {
            throw new Error(`Game ${number}, slot ${slot} is missing a known drafter or character.`);
          }

          return { slot, type, drafterId, character };
        })
        .sort((left, right) => left.slot - right.slot);

      if (!actions.length || new Set(actions.map((action) => action.slot)).size !== actions.length) {
        throw new Error(`Game ${number} must contain uniquely ordered draft actions.`);
      }

      return {
        number,
        id: String(game.id ?? `game-${number}`),
        actions,
      };
    })
    .sort((left, right) => left.number - right.number);

  if (!games.length || new Set(games.map((game) => game.number)).size !== games.length) {
    throw new Error("Snapshot must contain games with unique sequence numbers.");
  }

  return {
    seriesId: String(source.id ?? "unknown"),
    teams: teamIds,
    games,
  };
}