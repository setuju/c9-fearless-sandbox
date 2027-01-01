# AR Tactical Overlay — Technical Specification (Category 1, Stretch)

> Current state: this is a Category 1 stretch spec and is not implemented in this repository. The Category 2 app is the `/` hub plus `/simulator`, `/teams`, `/intel`, `/replay`, `/history`, and `/scenario` as described in `README.md`.

## 1. Problem Statement

VALORANT coaches review VODs on a monitor. To check a player's ability-cast angle or Operator sightline, they must switch to a separate telemetry tool, find the round, and mentally map the 3D data back onto the VOD. This context-switching is expensive. The AR Tactical Overlay lets the coach **point a phone at the monitor** and see the GRID ability vectors overlaid directly on the VOD frame.

## 2. Why This Is Different

STRATA9 and C9 StratLens render telemetry in a **virtual 2D/3D canvas** inside the browser. The AR overlay brings the telemetry to the **physical VOD screen** the coach is already watching. No window-switching. No mental coordinate mapping.

## 3. Technical Approach

### Data Source
- GRID VALORANT ability supplements: 3D coordinates and aim vectors (`view`) for every ability cast.
- The starter repo's `val/ability-supplements/` directory contains 856 files with this data.

### AR Pipeline (Unity + AR Foundation + Rider)

1. **Camera feed**: Use AR Foundation's `ARCameraManager` to get the phone's camera texture.
2. **Manual anchor calibration**: The coach taps 2–3 known map landmarks on the VOD frame (e.g., A-site default plant, B-main entrance). The app stores their screen coordinates.
3. **Homography solve**: Given the 3D world coordinates of the anchors (from GRID map data) and their 2D screen coordinates, solve the homography matrix `H` that maps world → screen.
4. **Projection**: For every ability cast in the current round, project its 3D origin and aim vector through `H` and draw the resulting ray as a `LineRenderer` in AR space.
5. **Round scrubbing**: A minimal UI lets the coach step forward/backward through rounds; the overlay updates in sync.

### Simplification for Hackathon Scope
- **Do not attempt automatic map recognition.** Manual anchor calibration is sufficient for a demo and removes the hardest CV problem.
- **Do not render the full map geometry.** Only render ability rays and Operator sightline cones.
- **Use a single VALORANT map** (e.g., Ascent) for the demo. Expand later if time permits.

### JetBrains Toolchain
- **Rider 2026.1** with Unity support (full Unity profiler integration is a highlight of the 2026.1 release).
- **AR Foundation 6.5** with `com.unity.ide.rider` 3.0.40.
- **Junie** for generating the homography solver and its unit tests. The homography math is error-prone; having an agent generate tests against known point correspondences is high-leverage.

## 4. Demo Flow (3-Minute Video)

- **0:00–0:20**: Show the coach switching between VOD and telemetry tool. Hook: "The data is in one place, the game is in another."
- **0:20–1:00**: Show the AR overlay: phone pointed at monitor, ability rays superimposed. The coach says: "Sova's arrow is aimed 12 degrees off the default plant — that's why it missed."
- **1:00–1:40**: Show the manual anchor calibration (2 taps). Explain that automatic recognition is future work.
- **1:40–2:30**: Rider + Junie workflow: the agent that generated the homography tests, and the debugging session where we caught a sign error in the projection matrix.
- **2:30–3:00**: Wrap-up.

## 5. Risk Assessment

| Risk | Mitigation |
|---|---|
| Homography drift on a curved monitor | Use a flat monitor for the demo; document the limitation |
| AR Foundation setup time | Allocate 2 full days for environment setup; use the official AR setup guide |
| 3D data alignment | Pre-validate 5 known anchor points against GRID map coordinates |
| Rider/Unity build issues | Use Rider 2026.1, which has first-class Unity profiling support |

## 6. Why This Wins Category 1

Category 1 submissions are dominated by 2D/3D browser dashboards. The AR overlay is the only submission that changes the **physical workflow** of the coach. Even a rough prototype with one map and manual calibration demonstrates a fundamentally different interaction model.
