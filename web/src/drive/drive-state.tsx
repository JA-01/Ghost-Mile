import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { METERS_PER_MILE, bearingAtMile, pointAtMile } from '@ghostmile/shared';
import type { LngLat, PlaceSummary } from '@ghostmile/shared';
import { usePlaces, useRoute } from '../lib/data.ts';
import { playArrivalSound } from '../lib/player.tsx';

export interface DriveApi {
  ready: boolean;
  mile: number;
  position: LngLat;
  bearing: number;
  moving: boolean;
  speed: number;
  currentPlaceId: string | null;
  parkedPlaceId: string | null;
  arrivalSeq: number;
  start(): void;
  stop(): void;
  setSpeed(x: number): void;
  driveTo(placeId: string): void;
  jumpToMile(mile: number): void;
}

const CAR_MPH = 65;
const RUN_UP_MILES = 1.5;

interface Sim {
  mile: number;
  moving: boolean;
  speed: number;
  parkedPlaceId: string | null;
  arrivalSeq: number;
  /** Place the car last arrived at (or was parked in); cleared once the car leaves its zone. */
  lastArrived: string | null;
}

const INITIAL: Sim = {
  mile: 0,
  moving: false,
  speed: 60,
  parkedPlaceId: null,
  arrivalSeq: 0,
  lastArrived: null,
};

function zoneAt(places: readonly PlaceSummary[], mile: number): PlaceSummary | null {
  let best: PlaceSummary | null = null;
  let bestM = Infinity;
  for (const p of places) {
    const d = Math.abs(mile - p.mile) * METERS_PER_MILE;
    if (d <= p.radiusM && d < bestM) {
      best = p;
      bestM = d;
    }
  }
  return best;
}

const DriveContext = createContext<DriveApi | undefined>(undefined);

export function DriveProvider({ children }: { children: ReactNode }): JSX.Element {
  const route = useRoute().data;
  const places = usePlaces().data;

  const simRef = useRef<Sim>(INITIAL);
  const [sim, setSim] = useState<Sim>(INITIAL);
  const placesRef = useRef<readonly PlaceSummary[]>([]);
  placesRef.current = places ?? [];
  const lengthRef = useRef(0);
  lengthRef.current = route?.lengthMiles ?? 0;

  const commit = useCallback((patch: Partial<Sim>) => {
    simRef.current = { ...simRef.current, ...patch };
    setSim(simRef.current);
  }, []);

  useEffect(() => {
    if (!sim.moving || !route) return;
    let raf = 0;
    let last = performance.now();
    const frame = (t: number) => {
      const dt = Math.min(Math.max(t - last, 0) / 1000, 0.25);
      last = t;
      const s = simRef.current;
      if (!s.moving) return;
      const mile = Math.min(route.lengthMiles, s.mile + (CAR_MPH / 3600) * s.speed * dt);
      const zone = zoneAt(placesRef.current, mile);
      const lastArrived = s.lastArrived !== null && zone?.id !== s.lastArrived ? null : s.lastArrived;
      if (zone && zone.id !== lastArrived) {
        commit({
          mile,
          moving: false,
          parkedPlaceId: zone.id,
          arrivalSeq: s.arrivalSeq + 1,
          lastArrived: zone.id,
        });
        playArrivalSound();
        return;
      }
      if (mile >= route.lengthMiles) {
        commit({ mile, moving: false, parkedPlaceId: zone?.id ?? null, lastArrived });
        return;
      }
      commit({ mile, lastArrived });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [sim.moving, route, commit]);

  const start = useCallback(() => {
    const s = simRef.current;
    if (s.moving) return;
    const atEnd = lengthRef.current > 0 && s.mile >= lengthRef.current;
    commit(
      atEnd
        ? { mile: 0, moving: true, parkedPlaceId: null, lastArrived: null }
        : { moving: true, parkedPlaceId: null },
    );
  }, [commit]);

  const stop = useCallback(() => {
    const zone = zoneAt(placesRef.current, simRef.current.mile);
    commit({ moving: false, parkedPlaceId: zone?.id ?? null, lastArrived: zone?.id ?? null });
  }, [commit]);

  const setSpeed = useCallback((x: number) => commit({ speed: x }), [commit]);

  const driveTo = useCallback(
    (placeId: string) => {
      const place = placesRef.current.find((p) => p.id === placeId);
      if (!place) return;
      const mile = Math.max(0, place.mile - place.radiusM / METERS_PER_MILE - RUN_UP_MILES);
      commit({ mile, moving: true, parkedPlaceId: null, lastArrived: null });
    },
    [commit],
  );

  const jumpToMile = useCallback(
    (mile: number) => {
      const max = lengthRef.current > 0 ? lengthRef.current : Math.max(mile, 0);
      commit({
        mile: Math.min(Math.max(mile, 0), max),
        moving: false,
        parkedPlaceId: null,
        lastArrived: null,
      });
    },
    [commit],
  );

  const ready = route !== undefined && places !== undefined;
  const position = useMemo<LngLat>(
    () => (route ? pointAtMile(route, sim.mile) : [0, 0]),
    [route, sim.mile],
  );
  const bearing = useMemo(() => (route ? bearingAtMile(route, sim.mile) : 0), [route, sim.mile]);
  const currentPlaceId = useMemo(
    () => zoneAt(places ?? [], sim.mile)?.id ?? null,
    [places, sim.mile],
  );

  const value = useMemo<DriveApi>(
    () => ({
      ready,
      mile: sim.mile,
      position,
      bearing,
      moving: sim.moving,
      speed: sim.speed,
      currentPlaceId,
      parkedPlaceId: sim.parkedPlaceId,
      arrivalSeq: sim.arrivalSeq,
      start,
      stop,
      setSpeed,
      driveTo,
      jumpToMile,
    }),
    [ready, sim, position, bearing, currentPlaceId, start, stop, setSpeed, driveTo, jumpToMile],
  );

  return <DriveContext.Provider value={value}>{children}</DriveContext.Provider>;
}

export function useDrive(): DriveApi {
  const drive = useContext(DriveContext);
  if (drive === undefined) {
    throw new Error('useDrive must be used within a DriveProvider.');
  }
  return drive;
}
