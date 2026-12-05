import { readFile } from "node:fs/promises";
import { loadChampionRoles } from "./scoring.mjs";

const championRoles = loadChampionRoles(JSON.parse(
  await readFile(new URL("./champion-roles.json", import.meta.url), "utf8"),
));

export async function loadDataset(path) {
  const contents = await readFile(path, "utf8");
  return normalizeDataset(JSON.parse(contents), championRoles);
}

export function normalizeDataset(source, roleMap = championRoles) {
  const scenario = source?.scenario ?? source;
  if (!scenario || !Array.isArray(scenario.teams) || !Array.isArray(scenario.games)) {
    throw new Error("Snapshot must contain teams and games arrays.");
  }

  const teamIds = scenario.teams.map((team) => String(
    typeof team === "string" ? team : team?.id ?? "",
  ));
  if (teamIds.length !== 2 || teamIds.some((id) => !id) || new Set(teamIds).size !== 2) {
    throw new Error("Snapshot must identify exactly two distinct teams.");
  }

  const games = scenario.games
    .map((game) => {
      const number = Number(game?.number ?? game?.sequenceNumber);
      const rawActions = game?.actions ?? game?.draftActions;
      if (!Number.isInteger(number) || number < 1 || !Array.isArray(rawActions)) {
        throw new Error("Each game must have a positive sequence number and draft actions array.");
      }

      const actions = rawActions
        .map((action) => {
          const slot = Number(action?.slot ?? action?.sequenceNumber);
          const type = String(action?.type ?? "").toLowerCase();
          const drafterId = String(action?.drafterId ?? action?.drafter?.id ?? "");
          const character = String(action?.character ?? action?.draftable?.name ?? "").trim();
          const side = String(action?.side ?? "").toLowerCase();

          if (!Number.isInteger(slot) || slot < 1 || !["pick", "ban"].includes(type)) {
            throw new Error(`Game ${number} contains an invalid draft action.`);
          }
          if (!teamIds.includes(drafterId) || !character) {
            throw new Error(`Game ${number}, slot ${slot} is missing a known drafter or character.`);
          }
          if (side && !["blue", "red"].includes(side)) {
            throw new Error(`Game ${number}, slot ${slot} contains an invalid team side.`);
          }

          return { slot, type, drafterId, character, ...(side ? { side } : {}) };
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
    seriesId: String(scenario.seriesId ?? source?.id ?? "unknown"),
    teams: teamIds,
    games,
    championRoles: roleMap,
    profile: source?.profile ?? null,
    metadata: source?.metadata ?? null,
  };
}