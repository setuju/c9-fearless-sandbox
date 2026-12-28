import { findChampionEntry } from "./champions.mjs";

const ROLES = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];

export function buildProfileSummary(profile, championRoles = {}, scenarioSeriesId = "") {
  if (!profile || !Array.isArray(profile.seriesIds) || !Array.isArray(profile.draftActions)) {
    throw new Error("Opponent profile data is unavailable.");
  }
  if (!profile.teamId || !profile.teamName || profile.seriesIds.length === 0) {
    throw new Error("Opponent profile is missing team or series metadata.");
  }

  const seriesIds = new Set(profile.seriesIds.map(String));
  if (seriesIds.size !== profile.seriesIds.length || seriesIds.has(String(scenarioSeriesId))) {
    throw new Error("Opponent profile series are invalid or include the held-out scenario.");
  }

  const counts = { pick: new Map(), ban: new Map() };
  for (const action of profile.draftActions) {
    const seriesId = String(action.seriesId ?? "");
    const type = String(action.type ?? "").toLowerCase();
    const character = String(action.character ?? "").trim();
    if (!seriesIds.has(seriesId) || !["pick", "ban"].includes(type) || !character) {
      throw new Error("Opponent profile contains an invalid or out-of-profile draft action.");
    }

    const roles = findChampionEntry(championRoles, character)?.roles ?? [];
    for (const role of roles) {
      if (!ROLES.includes(role)) continue;
      const byCharacter = counts[type].get(role) ?? new Map();
      const item = byCharacter.get(character) ?? { samples: 0, series: new Set() };
      item.samples += 1;
      item.series.add(seriesId);
      byCharacter.set(character, item);
      counts[type].set(role, byCharacter);
    }
  }

  const summarize = (type) => Object.fromEntries(ROLES.map((role) => {
    const byCharacter = counts[type].get(role) ?? new Map();
    const top = [...byCharacter.entries()]
      .map(([character, item]) => ({ character, samples: item.samples, seriesCount: item.series.size }))
      .sort((left, right) => right.samples - left.samples || left.character.localeCompare(right.character, "en-US"))
      .slice(0, 3);
    return [role, top];
  }));

  const observedCounts = [...[...counts.pick.values(), ...counts.ban.values()]
    .flatMap((byCharacter) => [...byCharacter.values()].map(({ samples }) => samples))];
  const averageComfortShrinkage = observedCounts.length
    ? Number((observedCounts.reduce((sum, n) => sum + (1 - n / (n + 3)), 0) / observedCounts.length).toFixed(4))
    : null;

  return {
    profile: {
      teamId: String(profile.teamId),
      teamName: String(profile.teamName),
      seriesIds: [...profile.seriesIds],
    },
    summary: {
      seriesCount: seriesIds.size,
      sampleCount: profile.draftActions.length,
      picksByRole: summarize("pick"),
      bansByRole: summarize("ban"),
      averageComfortShrinkage,
    },
    metadata: {
      scenarioExcluded: true,
      profileSeriesCount: seriesIds.size,
    },
  };
}