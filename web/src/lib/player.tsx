import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import type { GhostView } from '@ghostmile/shared';
import { useDemoClock } from './demo-clock.tsx';
import { useTraveler } from './traveler.tsx';

export type PlayResult = { played: 'audio' | 'text'; skipped: boolean };

export interface Player {
  current: GhostView | null;
  mode: 'audio' | 'text' | null;
  startedAt: number | null;
  durationSec: number;
  queue: GhostView[];
  playQueue(ghosts: GhostView[]): void;
  playOne(ghost: GhostView): Promise<PlayResult>;
  skip(): void;
  stop(): void;
}

interface Snapshot {
  current: GhostView | null;
  mode: 'audio' | 'text' | null;
  startedAt: number | null;
  durationSec: number;
  queue: GhostView[];
}

/** The item playing now; `mode` flips to text when the clip cannot play. */
interface Active {
  ghost: GhostView;
  mode: 'audio' | 'text';
  resolve(result: PlayResult): void;
}

const IDLE: Snapshot = { current: null, mode: null, startedAt: null, durationSec: 0, queue: [] };

const PlayerContext = createContext<Player | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }): JSX.Element {
  const { markHeard } = useTraveler();
  const { now } = useDemoClock();
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  }, [now]);
  const markHeardRef = useRef(markHeard);
  useEffect(() => {
    markHeardRef.current = markHeard;
  }, [markHeard]);

  const [snap, setSnap] = useState<Snapshot>(IDLE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const activeRef = useRef<Active | null>(null);
  /** Bumped by every playQueue/playOne/stop; a runner whose generation is stale stops advancing. */
  const runRef = useRef(0);

  const release = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
  }, []);

  /** Ends the active item. `heard` marks it heard (finished or skipped, not stopped). */
  const finish = useCallback(
    (skipped: boolean, heard: boolean) => {
      const active = activeRef.current;
      if (!active) return;
      activeRef.current = null;
      release();
      if (heard) markHeardRef.current(active.ghost.id);
      active.resolve({ played: active.mode, skipped });
    },
    [release],
  );

  const startTimer = useCallback(
    (active: Active) => {
      timerRef.current = window.setTimeout(() => {
        if (activeRef.current === active) finish(false, true);
      }, active.ghost.durationSec * 1000);
    },
    [finish],
  );

  const playItem = useCallback(
    (ghost: GhostView, queue: GhostView[]): Promise<PlayResult> =>
      new Promise<PlayResult>((resolve) => {
        const url = ghost.audioUrl;
        const active: Active = { ghost, mode: url ? 'audio' : 'text', resolve };
        activeRef.current = active;
        setSnap({
          current: ghost,
          mode: active.mode,
          startedAt: performance.now(),
          durationSec: ghost.durationSec,
          queue,
        });
        if (!url) {
          startTimer(active);
          return;
        }

        const audio = audioRef.current ?? (audioRef.current = new Audio());
        const fallBackToText = () => {
          if (activeRef.current !== active || active.mode === 'text') return;
          release();
          active.mode = 'text';
          setSnap((s) => (s.current === ghost ? { ...s, mode: 'text', startedAt: performance.now() } : s));
          startTimer(active);
        };
        audio.onended = () => {
          if (activeRef.current === active) finish(false, true);
        };
        audio.onerror = fallBackToText;
        audio.src = `${url}?now=${encodeURIComponent(nowRef.current)}`;
        audio.play().catch(fallBackToText);
      }),
    [finish, release, startTimer],
  );

  const playQueue = useCallback(
    (ghosts: GhostView[]) => {
      const gen = ++runRef.current;
      finish(true, false);
      void (async () => {
        for (let i = 0; i < ghosts.length; i++) {
          if (runRef.current !== gen) return;
          await playItem(ghosts[i]!, ghosts.slice(i + 1));
        }
        if (runRef.current === gen) setSnap(IDLE);
      })();
    },
    [finish, playItem],
  );

  const playOne = useCallback(
    async (ghost: GhostView): Promise<PlayResult> => {
      const gen = ++runRef.current;
      finish(true, false);
      const result = await playItem(ghost, []);
      if (runRef.current === gen) setSnap(IDLE);
      return result;
    },
    [finish, playItem],
  );

  const skip = useCallback(() => finish(true, true), [finish]);

  const stop = useCallback(() => {
    runRef.current++;
    finish(true, false);
    setSnap(IDLE);
  }, [finish]);

  useEffect(
    () => () => {
      runRef.current++;
      activeRef.current = null;
      release();
    },
    [release],
  );

  const value = useMemo<Player>(
    () => ({ ...snap, playQueue, playOne, skip, stop }),
    [snap, playQueue, playOne, skip, stop],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer must be used inside PlayerProvider');
  return player;
}

/** The arrival chime; a missing file or a blocked autoplay is ignored. */
export function playArrivalSound(): void {
  const audio = new Audio('/sfx/arrival.mp3');
  audio.volume = 0.4;
  audio.play().catch(() => {});
}
