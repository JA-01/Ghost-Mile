import { useId, useState } from 'react';
import type { JSX } from 'react';
import { api } from '../lib/api.ts';
import { useDemoClock } from '../lib/demo-clock.tsx';
import { useArchiveVersion, useStats } from '../lib/data.ts';
import { useTraveler } from '../lib/traveler.tsx';
import { usePlayer } from '../lib/player.tsx';
import { dateInWords } from '../archive/format.ts';
import { useDrive } from './drive-state.tsx';
import './DemoPanel.css';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const SPEEDS = [10, 60, 240] as const;

export function DemoPanel(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clock = useDemoClock();
  const stats = useStats();
  const { newTraveler } = useTraveler();
  const player = usePlayer();
  const drive = useDrive();
  const { bump } = useArchiveVersion();
  const bodyId = useId();
  const speedId = useId();

  const next = stats.data?.nextUnseal ?? null;

  const openNextCapsule = () => {
    if (!next) return;
    clock.set(new Date(Date.parse(next.sealedUntil) + MINUTE_MS).toISOString());
  };

  const freshTraveler = () => {
    player.stop();
    newTraveler();
  };

  const resetRoad = async () => {
    setError(null);
    setResetting(true);
    try {
      player.stop();
      clock.reset();
      await api.reset(new Date().toISOString());
      newTraveler();
      bump();
      drive.jumpToMile(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The road could not be reset.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="drv-demo">
      <button
        type="button"
        className="gm-btn gm-btn--secondary gm-btn--small drv-demo__toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((o) => !o)}
      >
        Demo controls
      </button>
      {open && (
        <div id={bodyId} className="drv-demo__body">
          <p className="drv-demo__date">It is {dateInWords(clock.now)} on the road.</p>
          <div className="drv-demo__row">
            <button type="button" className="gm-btn gm-btn--secondary" onClick={() => clock.shift(DAY_MS)}>
              +1 day
            </button>
            <button
              type="button"
              className="gm-btn gm-btn--secondary"
              onClick={() => clock.shift(30 * DAY_MS)}
            >
              +1 month
            </button>
          </div>
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            onClick={openNextCapsule}
            disabled={!next}
          >
            Open the next capsule
          </button>
          <p className="drv-demo__note">
            {next
              ? `Opens at ${next.placeName} on ${dateInWords(next.sealedUntil)}.`
              : stats.error
                ? stats.error.message
                : stats.loading
                  ? 'Looking for sealed ghosts.'
                  : 'No sealed ghosts are waiting.'}
          </p>
          <button type="button" className="gm-btn gm-btn--secondary" onClick={clock.reset}>
            Back to today
          </button>
          <label className="drv-demo__speed" htmlFor={speedId}>
            Speed
            <select
              id={speedId}
              value={drive.speed}
              onChange={(e) => drive.setSpeed(Number(e.target.value))}
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="gm-btn gm-btn--secondary" onClick={freshTraveler}>
            New traveler
          </button>
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            onClick={() => void resetRoad()}
            disabled={resetting}
          >
            {resetting ? 'Resetting the road' : 'Reset the road'}
          </button>
          {error && (
            <p className="drv-demo__error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
