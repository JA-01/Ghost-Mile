import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { JSX, ReactNode } from 'react';

const STORAGE_KEY = 'ghostmile.traveler';

interface Traveler {
  travelerId: string;
  heard: ReadonlySet<string>;
  markHeard(id: string): void;
  newTraveler(): void;
}

interface Stored {
  travelerId: string;
  heard: ReadonlySet<string>;
}

const TravelerContext = createContext<Traveler | undefined>(undefined);

function freshTraveler(): Stored {
  return { travelerId: crypto.randomUUID(), heard: new Set() };
}

function readStored(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return freshTraveler();
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'travelerId' in parsed &&
      typeof parsed.travelerId === 'string' &&
      parsed.travelerId !== ''
    ) {
      const heard =
        'heard' in parsed && Array.isArray(parsed.heard)
          ? parsed.heard.filter((id): id is string => typeof id === 'string')
          : [];
      return { travelerId: parsed.travelerId, heard: new Set(heard) };
    }
  } catch {
    // Storage blocked or corrupt: start a new anonymous traveler.
  }
  return freshTraveler();
}

export function TravelerProvider({ children }: { children: ReactNode }): JSX.Element {
  const [stored, setStored] = useState(readStored);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ travelerId: stored.travelerId, heard: [...stored.heard] }),
      );
    } catch {
      // Storage blocked: the traveler lives for this tab only.
    }
  }, [stored]);

  const markHeard = useCallback((id: string) => {
    setStored((prev) =>
      prev.heard.has(id) ? prev : { travelerId: prev.travelerId, heard: new Set([...prev.heard, id]) },
    );
  }, []);

  const newTraveler = useCallback(() => setStored(freshTraveler()), []);

  const value = useMemo<Traveler>(
    () => ({ travelerId: stored.travelerId, heard: stored.heard, markHeard, newTraveler }),
    [stored, markHeard, newTraveler],
  );

  return <TravelerContext.Provider value={value}>{children}</TravelerContext.Provider>;
}

export function useTraveler(): Traveler {
  const value = useContext(TravelerContext);
  if (value === undefined) {
    throw new Error('useTraveler must be used within a TravelerProvider.');
  }
  return value;
}
