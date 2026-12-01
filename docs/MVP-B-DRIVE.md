# MVP part B: the Drive

You build the traveler app and the Keeper. Agent A builds the server, data and dashboard in parallel. Spec: `docs/CONTRACT.md`. Look: `DESIGN.md`. Demo to hit: `docs/PLAN.md` section 3.1.

**You own:** `web/` (except `web/src/archive/`, `web/public/sfx/`) and `agent/`. Touch nothing else; message A instead.
**Credits:** free tier. Build with `VITE_VOICE=false`: you type to the Keeper and its replies show as text. No voice sessions until the user says so.

## Get done, in order

1. **Scaffold** (once A's workspace lands): Vite + React + TS, tokens from `DESIGN.md`, router, API client, demo clock, a shared `RouteMap` (MapLibre, dark) and header. A uses both.
2. **Drive:** night map, simulated car driving the route, arrival when it enters a place (park, chime, open Listen), **Drive here** on any place, demo panel (clock jumps, speed, new traveler, reset).
3. **Listen:** play the arrival queue (main conversation first), threads with time gaps, sealed and faded rows, typed ghosts shown as text. Keeper and leaving are locked while driving.
4. **The Keeper:** agent config + prompt in `agent/`, `npm run keeper:push`. Text-only session in the app; client tools `play_ghost`, `open_recorder`, `show_place`. Voice mode path (WebRTC, mute mic during clips) ready behind `VITE_VOICE`.
5. **Leave:** type a ghost (text mode) or record up to 60 s (voice mode); lifetime, optional seal date, themes; clear error states.
6. **Join:** give A the `KeeperPanel` for the dashboard; run the demo script end to end twice.

## Done when

`npm test` and `npm run typecheck` pass and the demo script runs twice in a row from `npm run reset` in text mode.
