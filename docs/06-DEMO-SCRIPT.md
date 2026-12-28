# 3:00 Demo Script

This walkthrough shows the two timed pages of the deployed app: the freeform simulator and the history page. The freeform simulator is independent of the GRID fixture; the history page uses the held-out Karmine Corp–Team Vitality scenario. The Intel Info tab is not in the timed walkthrough.

| Time | Screen | Voiceover |
|---|---|---|
| 0:00–0:20 | Open `/` (simulator). Click “Play Blue”, start a draft. | “Two pages. One product. First, the freeform simulator.” |
| 0:20–1:10 | Complete 3 picks + 1 AI response. Point at the loading art, item groups under each pick, counter-fit score in the preview panel. | “Real tournament draft order. Real champion art. Item suggestions for every pick: core, counter based on the lane matchup, and team synergy.” |
| 1:10–1:40 | Click an item icon → drawer opens with stats, build path, reason. Close. Copy draft summary. | “Every recommendation is auditable. Every item has a build path and a reason.” |
| 1:40–2:10 | Click “GRID History” → show the Karmine Corp profile card, then start a forecast and reveal the actual action. | “Second page: GRID data. The simulator is the freeform sandbox. History is the training ground against a real opponent.” |
| 2:10–2:40 | Show `c9-fearless-sandbox/src/counterEngine.mjs` (`COUNTER_WEIGHTS`), `champion-roles.json` (`threatTags`, `laneOpponentSoftCounters`), and `.junie/plans/hackathon-direction-spec.md`. | “The counter engine weights lane matchup at 45% for top lane, 35% for mid. Roles differ because the game differs.” |
| 2:40–3:00 | End card with live URL, repo URL, and license. | “Live at c9-fearless-sandbox-ec0track.vercel.app. Open source. Built with Junie by JetBrains.” |

The demo schedule totals 3:00. No Air, WebStorm, Rider, or IntelliJ use is claimed.

Note: the timed script covers the simulator and the GRID history page. The Intel Info tab at `/intel` (commit `2bd7d3e`, dataset `public/lol-intel.json`) is not part of the 3:00 cut. Its Bento Grid redesign, Chart.js charts, dnd-kit interactions, and Three.js background are pending and must not be shown as finished.