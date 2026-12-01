import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export interface DemoClock {
  /** Stable demo time as an ISO 8601 string. It does not tick on its own. */
  now: string;
  /** Move the demo clock forward or backward by milliseconds. */
  shift(ms: number): void;
  /** Jump to an explicit ISO 8601 instant. */
  set(iso: string): void;
  /** Return to the real current time. */
  reset(): void;
}

const DemoClockContext = createContext<DemoClock | undefined>(undefined);

function toIso(value: string): string {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new TypeError('DemoClock expected an ISO 8601 date string.');
  }
  return new Date(ms).toISOString();
}

export function DemoClockProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => new Date().toISOString());

  const shift = useCallback((ms: number) => {
    if (!Number.isFinite(ms)) {
      throw new TypeError('DemoClock.shift expects a number of milliseconds.');
    }
    setNow((current) => new Date(Date.parse(current) + ms).toISOString());
  }, []);

  const set = useCallback((iso: string) => {
    setNow(toIso(iso));
  }, []);

  const reset = useCallback(() => {
    setNow(new Date().toISOString());
  }, []);

  const value = useMemo<DemoClock>(
    () => ({ now, shift, set, reset }),
    [now, shift, set, reset],
  );

  return <DemoClockContext.Provider value={value}>{children}</DemoClockContext.Provider>;
}

export function useDemoClock(): DemoClock {
  const clock = useContext(DemoClockContext);
  if (clock === undefined) {
    throw new Error('useDemoClock must be used within a DemoClockProvider.');
  }
  return clock;
}
