import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import type { ArchiveStats, PlaceDetail, PlaceSummary, RouteInfo } from '@ghostmile/shared';

import { api } from './api.ts';
import { useDemoClock } from './demo-clock.tsx';

export interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload(): void;
}

interface ArchiveVersion {
  version: number;
  bump(): void;
}

const ArchiveVersionContext = createContext<ArchiveVersion | undefined>(undefined);

export function ArchiveVersionProvider({ children }: { children: ReactNode }): JSX.Element {
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo<ArchiveVersion>(() => ({ version, bump }), [version, bump]);
  return createElement(ArchiveVersionContext.Provider, { value }, children);
}

export function useArchiveVersion(): ArchiveVersion {
  const value = useContext(ArchiveVersionContext);
  if (value === undefined) {
    throw new Error('useArchiveVersion must be used within an ArchiveVersionProvider.');
  }
  return value;
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Something went wrong on the road.');
}

interface Snapshot<T> {
  key: string | null;
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
}

type Loader<T> = (now: string, signal: AbortSignal) => Promise<T>;

/**
 * Fetches `load` whenever the key, the demo clock or the archive version changes.
 * Data for the same key stays on screen while a refetch is in flight; a new key starts empty.
 * A null key means "nothing to fetch".
 */
function useArchiveQuery<T>(key: string | null, load: Loader<T>): AsyncState<T> {
  const { now } = useDemoClock();
  const { version } = useArchiveVersion();
  const [reloads, setReloads] = useState(0);
  const [snap, setSnap] = useState<Snapshot<T>>({
    key,
    data: undefined,
    error: undefined,
    loading: key !== null,
  });
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (key === null) {
      setSnap({ key, data: undefined, error: undefined, loading: false });
      return;
    }
    const controller = new AbortController();
    setSnap((prev) =>
      prev.key === key
        ? { ...prev, loading: true }
        : { key, data: undefined, error: undefined, loading: true },
    );
    loadRef.current(now, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setSnap({ key, data, error: undefined, loading: false });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setSnap((prev) => ({
          key,
          data: prev.key === key ? prev.data : undefined,
          error: asError(error),
          loading: false,
        }));
      },
    );
    return () => controller.abort();
  }, [key, now, version, reloads]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);
  const current = snap.key === key;

  return {
    data: current ? snap.data : undefined,
    error: current ? snap.error : undefined,
    loading: current ? snap.loading : key !== null,
    reload,
  };
}

/* The route never changes at runtime: one request, shared by every caller. */
let routeCache: RouteInfo | undefined;
let routeRequest: Promise<RouteInfo> | undefined;

function loadRoute(now: string): Promise<RouteInfo> {
  routeRequest ??= api.route(now).then(
    (route) => {
      routeCache = route;
      return route;
    },
    (error: unknown) => {
      routeRequest = undefined;
      throw error;
    },
  );
  return routeRequest;
}

export function useRoute(): AsyncState<RouteInfo> {
  const { now } = useDemoClock();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data: RouteInfo | undefined; error: Error | undefined }>(
    () => ({ data: routeCache, error: undefined }),
  );
  const nowRef = useRef(now);
  nowRef.current = now;

  useEffect(() => {
    if (routeCache !== undefined) {
      setState({ data: routeCache, error: undefined });
      return;
    }
    let live = true;
    setState((prev) => ({ data: prev.data, error: undefined }));
    loadRoute(nowRef.current).then(
      (data) => {
        if (live) setState({ data, error: undefined });
      },
      (error: unknown) => {
        if (live) setState({ data: undefined, error: asError(error) });
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => {
    routeCache = undefined;
    routeRequest = undefined;
    setAttempt((n) => n + 1);
  }, []);

  return {
    data: state.data,
    error: state.error,
    loading: state.data === undefined && state.error === undefined,
    reload,
  };
}

const loadPlaces: Loader<PlaceSummary[]> = (now, signal) => api.places(now, signal);
const loadStats: Loader<ArchiveStats> = (now, signal) => api.stats(now, signal);

export function usePlaces(): AsyncState<PlaceSummary[]> {
  return useArchiveQuery('places', loadPlaces);
}

export function usePlaceDetail(placeId: string | null): AsyncState<PlaceDetail> {
  return useArchiveQuery(placeId, (now, signal) => api.place(placeId ?? '', now, signal));
}

export function useStats(): AsyncState<ArchiveStats> {
  return useArchiveQuery('stats', loadStats);
}
