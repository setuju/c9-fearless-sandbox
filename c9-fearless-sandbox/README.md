# Coach Stress-Test Sandbox — Sample App

A single-series prototype of the Coach Stress-Test Sandbox. It replays the three game drafts in the bundled snapshot and reveals each historical opponent action only after a forecast is submitted.

## Run

Requires Node.js 20 or newer. From this directory:

```bash
npm run dev
```

Open <http://127.0.0.1:4173>. Run the test suite with `npm test` and the Vercel-function checks with `npm run test:vercel`.

## Data boundary

This prototype uses the checked-in sample snapshot in `src/fixture.json`; it does not read or validate GRID CSV/`.jsonl.zst` feeds. The snapshot contains one series and three games, so there is no multi-series tendency profile or held-out-series analysis. The displayed score measures only agreement with each revealed historical action (action type and character); it is not draft correctness, match outcome, or a learned opponent tendency. Team identities are anonymized as Side A/Side B in the interface.

## Vercel

When importing the parent GitHub repository into Vercel, set the project Root Directory to `c9-fearless-sandbox`. Vercel serves the static app from `public/`, exposes the handlers in `api/`, and uses `vercel.json` to bundle the fixture with those functions. No environment variables or external services are required.

To test with Vercel's local routing, link this folder to a Vercel project once with `npx vercel link`, then run `npx vercel dev`. The stateless forecast token carries the selected game, side, and submitted forecasts between function requests; no in-memory session store is required. A GitHub push creates a Vercel preview only if the Vercel project is connected to this repository.

The bundled snapshot is licensed for hackathon use only. A public deployment is sample data, not a production GRID service, and must remain within that license.