# Agent B handoff

Work stopped on request. This branch is a partial snapshot based on `ec13baa` (A2–A4), not a runnable MVP. Agent A now owns the remaining work. The requirements are in [`MVP-B-DRIVE.md`](MVP-B-DRIVE.md), [`CONTRACT.md`](CONTRACT.md), and the demo in [`PLAN.md`](PLAN.md) §3.1.

## Landed in this snapshot

- `web/`: Vite/React workspace, browser entry, shared design tokens, typed API client, demo clock. Root `package-lock.json` is unchanged; regenerate it once `agent/package.json` is in place. For local development before updating the lock, `npm install --package-lock=false --ignore-scripts` worked.
- `agent/`: Keeper system prompt and pure `buildKeeperConfig(prompt, voice)` for the ElevenLabs agent. Smoke check passed for both modes (no API calls). No agent was provisioned and no sessions or audio were started.

## Continue here

1. Finish B0: add `web/src/app/routes.tsx`, `web/src/styles/base.css`, `web/src/ui/AppHeader.tsx`, and `web/src/ui/RouteMap.tsx`. Web typecheck currently fails on the missing `./app/routes` import in `main.tsx`; its CSS bundle also needs `base.css`.
2. Implement the simulated drive, proximity and arrival queue, parked-only Listen/Leave/Keeper, new traveler and clock/reset controls, and the Leave form. Use the real `/api` and `/audio` endpoints through Vite. Dashboard links were planned as `/?place=<id>&drive=1`.
3. Add `agent/package.json`, `agent/tsconfig.json` and `agent/push.ts`; create or update the private agent via `npm run keeper:push` in text mode, then put its ID in the local `.env`. Build the Keeper context and client using contract §8. The dashboard handoff was a named `KeeperPanel` from `web/src/keeper/KeeperPanel.tsx`, with `scope="road"` and optional `onShowPlace(placeId)`.
4. Wire `/archive/*`, regenerate the root lockfile, run `npm test` and `npm run typecheck`, and run the reset-to-dashboard text demo twice. Keep `VITE_VOICE=false`; do not generate seed audio or run voice sessions without user approval.

`AppHeader` was planned as a named export with no props. `RouteMap` was planned as a named export receiving `route`, `places`, optional `selectedPlaceId`, `onSelectPlace(placeId)`, `car: { position, bearing }`, and `className`. Neither component has been written.
