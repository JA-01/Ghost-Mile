import { useId } from 'react';
import type { JSX } from 'react';
import { METERS_PER_MILE } from '@ghostmile/shared';
import type { PlaceSummary, RouteInfo } from '@ghostmile/shared';
import './TripBar.css';

const SPEEDS = [
  { value: 10, label: 'Slow' },
  { value: 60, label: 'Steady' },
  { value: 240, label: 'Fast' },
] as const;

export function milesInWords(miles: number): string {
  const n = Math.max(1, Math.round(miles));
  return `${n} ${n === 1 ? 'mile' : 'miles'}`;
}

function zoneMiles(place: PlaceSummary): number {
  return place.radiusM / METERS_PER_MILE;
}

/** The place whose zone contains this mile, if any. */
export function placeAtMile(places: readonly PlaceSummary[], mile: number): PlaceSummary | undefined {
  return places.find((p) => Math.abs(mile - p.mile) <= zoneMiles(p));
}

/** The first place whose zone still lies ahead of this mile. `places` sorted by mile. */
export function nextPlaceAfter(places: readonly PlaceSummary[], mile: number): PlaceSummary | undefined {
  return places.find((p) => p.mile - zoneMiles(p) > mile);
}

function statusText(places: readonly PlaceSummary[], mile: number, moving: boolean, started: boolean): string {
  const here = placeAtMile(places, mile);
  const next = nextPlaceAfter(places, mile);
  if (!started) {
    const start = here ?? [...places].reverse().find((p) => p.mile <= mile);
    return start ? `Ready at ${start.name}` : 'Ready to drive';
  }
  if (moving) {
    if (here) return `Driving through ${here.name}`;
    return next ? `Driving, ${milesInWords(next.mile - mile)} to ${next.name}` : 'Driving to the end of the road';
  }
  if (here) return `You're at ${here.name}`;
  return next ? `Stopped, ${milesInWords(next.mile - mile)} to ${next.name}` : 'Stopped at the end of the road';
}

export function TripBar(props: {
  route: RouteInfo;
  places: PlaceSummary[];
  mile: number;
  moving: boolean;
  started: boolean;
  speed: number;
  onSetSpeed(x: number): void;
  onToggleDrive(): void;
  onDriveTo(placeId: string): void;
}): JSX.Element {
  const { route, places, mile, moving, started, speed, onSetSpeed, onToggleDrive, onDriveTo } = props;
  const speedLabelId = useId();
  const length = route.lengthMiles > 0 ? route.lengthMiles : 1;
  const progress = Math.min(1, Math.max(0, mile / length));
  const next = nextPlaceAfter(places, mile);
  const here = placeAtMile(places, mile);
  const atEnd = !next && !here && mile >= length - 0.05;
  /** Stopped at the last place: pressing Start sends the car back to the beginning. */
  const replay = !next && here !== undefined && mile >= length - 0.05;

  const primaryLabel = moving
    ? 'Stop'
    : replay
      ? 'Drive the road again'
      : started
        ? 'Keep driving'
        : 'Start the drive';

  return (
    <section className="drv-trip" aria-label="The road">
      <div className="drv-trip__lead">
        <button
          type="button"
          className="gm-btn gm-btn--primary drv-trip__primary"
          onClick={onToggleDrive}
          disabled={!moving && atEnd}
        >
          {primaryLabel}
        </button>
        <p className="drv-trip__status" aria-live="polite">
          {statusText(places, mile, moving, started)}
        </p>
      </div>

      <div className="drv-trip__track">
        <div className="drv-trip__line" aria-hidden="true">
          <span className="drv-trip__fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
        <ol className="drv-trip__places">
          {places.map((p, i) => {
            const pct = (p.mile / length) * 100;
            const edge = pct < 6 ? ' drv-trip__place--start' : pct > 94 ? ' drv-trip__place--end' : '';
            const side = i % 2 === 0 ? ' drv-trip__place--below' : ' drv-trip__place--above';
            const passed = p.mile <= mile ? ' drv-trip__place--passed' : '';
            const isHere = here?.id === p.id;
            return (
              <li
                key={p.id}
                className={`drv-trip__place${edge}${side}${passed}`}
                style={{ left: `${pct}%` }}
              >
                <button
                  type="button"
                  className="drv-trip__tick"
                  onClick={() => onDriveTo(p.id)}
                  aria-current={isHere ? 'location' : undefined}
                  aria-label={isHere ? `${p.name}, you're here` : `Drive to ${p.name}`}
                >
                  <span className="drv-trip__dot" aria-hidden="true" />
                  <span className="drv-trip__name">{p.name}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <span
          className="drv-trip__car"
          style={{ left: `${progress * 100}%` }}
          role="img"
          aria-label={`You, ${Math.round(mile)} of ${Math.round(length)} miles along`}
        />
      </div>

      <div className="drv-trip__side">
        <p className="drv-trip__next">
          {moving
            ? '\u00a0'
            : next
              ? `Next: ${next.name} in ${milesInWords(next.mile - mile)}`
              : 'This is the end of the road'}
        </p>
        <div className="drv-trip__speed" role="group" aria-labelledby={speedLabelId}>
          <span id={speedLabelId} className="drv-trip__speed-label">
            Speed
          </span>
          {SPEEDS.map((s) => (
            <button
              key={s.value}
              type="button"
              className="drv-trip__speed-option"
              aria-pressed={speed === s.value}
              onClick={() => onSetSpeed(s.value)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
