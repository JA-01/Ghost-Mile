import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { METERS_PER_MILE } from '@ghostmile/shared';
import type { PlaceSummary } from '@ghostmile/shared';
import { AppHeader } from '../ui/AppHeader.tsx';
import { RouteMap } from '../ui/RouteMap.tsx';
import { usePlaces, useRoute } from '../lib/data.ts';
import { KeeperPanel } from '../keeper/KeeperPanel.tsx';
import { useDrive } from './drive-state.tsx';
import { ListenPanel } from './ListenPanel.tsx';
import { DemoPanel } from './DemoPanel.tsx';
import { TripBar, milesInWords, nextPlaceAfter } from './TripBar.tsx';
import { Intro } from './Intro.tsx';
import './DrivePage.css';

/** The Keeper hears about places this far ahead of their zone. */
const APPROACH_MILES = 5;
/** On arrival the voices wait until the Keeper has spoken and then been quiet this long. */
const KEEPER_SILENCE_MS = 700;
/** ...but never longer than this. */
const KEEPER_HOLD_MAX_MS = 12_000;

interface DriveEvent {
  seq: number;
  text: string;
}

interface Narration {
  seq: number;
  lastMile: number;
  lastMoving: boolean;
  seenArrival: number;
  /** Name of the place the last event arrived at; cleared by any other event. */
  arrivedName: string | null;
  approached: Set<string>;
  halfwayDone: boolean;
}

function voicesInWords(n: number, kind: string): string {
  return `${n} ${kind} ${n === 1 ? 'voice' : 'voices'}`;
}

function approachText(place: PlaceSummary, mile: number): string {
  const ahead = Math.max(1, Math.round(place.mile - mile));
  const { open, sealed } = place.counts;
  const voices =
    open > 0
      ? `${voicesInWords(open, 'open')}${sealed > 0 ? ` and ${sealed} sealed` : ''}`
      : `${voicesInWords(sealed, 'sealed')}, none open`;
  return `Approaching ${place.name}, mile ${place.mile.toFixed(1)}, about ${ahead} ${ahead === 1 ? 'mile' : 'miles'} ahead. ${voices}.`;
}

const INTRO_KEY = 'ghostmile.intro.seen';

function themesInWords(themes: readonly string[]): string | null {
  if (themes.length === 0) return null;
  const list = themes.length === 1 ? themes[0] : `${themes.slice(0, -1).join(', ')} and ${themes.at(-1)}`;
  return `Voices about ${list}.`;
}

function countsInWords(place: PlaceSummary): string {
  const { open, sealed } = place.counts;
  const total = open + sealed;
  if (total === 0) return 'No voices yet';
  const voices = `${total} ${total === 1 ? 'voice' : 'voices'}`;
  return sealed > 0 ? `${voices}, ${sealed} sealed` : voices;
}

function distanceInWords(place: PlaceSummary, mile: number): string {
  if (Math.abs(mile - place.mile) <= place.radiusM / METERS_PER_MILE) return "You're here";
  const d = place.mile - mile;
  return d > 0 ? `${milesInWords(d)} ahead` : `${milesInWords(-d)} back`;
}

export function DrivePage(): JSX.Element {
  const drive = useDrive();
  const route = useRoute();
  const places = usePlaces();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [focusPlaceId, setFocusPlaceId] = useState<string | null>(null);
  const [driveEvent, setDriveEvent] = useState<DriveEvent | null>(null);
  const [arrivedPlaceId, setArrivedPlaceId] = useState<string | null>(null);
  const [started, setStarted] = useState(() => drive.moving || drive.mile > 0);
  const [introOpen, setIntroOpen] = useState(() => localStorage.getItem(INTRO_KEY) === null);
  const seenArrival = useRef(drive.arrivalSeq);
  const [keeperSpeaking, setKeeperSpeaking] = useState(false);
  const [keeperVoiceLive, setKeeperVoiceLive] = useState(false);
  /** The last arrival whose voices may start; a newer arrivalSeq holds its queue for the Keeper. */
  const [releasedArrival, setReleasedArrival] = useState(drive.arrivalSeq);
  /** The arrival during which the Keeper has started speaking. */
  const keeperSpokeFor = useRef<number | null>(null);
  const handledQuery = useRef<string | null>(null);
  const narration = useRef<Narration>({
    seq: 0,
    lastMile: drive.mile,
    lastMoving: drive.moving,
    seenArrival: drive.arrivalSeq,
    arrivedName: null,
    approached: new Set(),
    halfwayDone: false,
  });

  const sortedPlaces = useMemo(
    () => (places.data ? [...places.data].sort((a, b) => a.mile - b.mile) : []),
    [places.data],
  );
  const placeById = useCallback(
    (id: string | null) => (id === null ? undefined : sortedPlaces.find((p) => p.id === id)),
    [sortedPlaces],
  );

  const { ready, driveTo, moving, arrivalSeq, parkedPlaceId, mile, start, stop } = drive;

  const closeIntro = useCallback(() => {
    localStorage.setItem(INTRO_KEY, '1');
    setIntroOpen(false);
  }, []);
  const startFromIntro = useCallback(() => {
    closeIntro();
    start();
  }, [closeIntro, start]);

  useEffect(() => {
    if (moving) setStarted(true);
  }, [moving]);
  const lengthMiles = route.data?.lengthMiles ?? 0;

  // Narrate the drive to the Keeper: approaches, arrivals, departures, halfway.
  useEffect(() => {
    if (!ready || lengthMiles <= 0) return;
    const n = narration.current;
    const texts: string[] = [];
    const half = lengthMiles / 2;

    if (mile < n.lastMile) {
      n.approached.clear();
      n.halfwayDone = mile >= half;
    }

    if (arrivalSeq !== n.seenArrival) {
      n.seenArrival = arrivalSeq;
      const place = sortedPlaces.find((p) => p.id === parkedPlaceId);
      if (place) {
        const { open, sealed } = place.counts;
        const voices =
          open > 0
            ? 'Its voices are starting to play.'
            : sealed > 0
              ? 'Its voices are sealed.'
              : 'No voices were left here.';
        texts.push(`Arrived and parked at ${place.name}, mile ${place.mile.toFixed(1)}. ${voices}`);
        n.arrivedName = place.name;
      }
    }

    if (moving && !n.lastMoving && n.arrivedName !== null) {
      texts.push(`Driving on from ${n.arrivedName}.`);
      n.arrivedName = null;
    }

    if (moving && !n.halfwayDone && n.lastMile < half && mile >= half) {
      n.halfwayDone = true;
      const next = sortedPlaces.find((p) => p.mile > mile);
      texts.push(
        `Halfway along the road, mile ${mile.toFixed(1)}. ${next ? `Next place: ${next.name}.` : 'No more places ahead.'}`,
      );
      n.arrivedName = null;
    }

    for (const p of sortedPlaces) {
      if (mile > p.mile) {
        n.approached.delete(p.id);
        continue;
      }
      if (!moving || n.approached.has(p.id)) continue;
      const zoneStart = p.mile - p.radiusM / METERS_PER_MILE;
      if (mile >= zoneStart || zoneStart - mile > APPROACH_MILES) continue;
      if (p.counts.open + p.counts.sealed === 0) continue;
      n.approached.add(p.id);
      texts.push(approachText(p, mile));
      n.arrivedName = null;
    }

    n.lastMile = mile;
    n.lastMoving = moving;
    if (texts.length > 0) setDriveEvent({ seq: ++n.seq, text: texts.join(' ') });
  }, [ready, lengthMiles, mile, moving, arrivalSeq, parkedPlaceId, sortedPlaces]);

  // ?place=<id>[&drive=1] from the dashboard.
  useEffect(() => {
    const placeId = params.get('place');
    if (!placeId || !ready) return;
    const key = params.toString();
    if (handledQuery.current === key) return;
    handledQuery.current = key;
    setSelectedPlaceId(placeId);
    setFocusPlaceId(placeId);
    if (params.get('drive') === '1') {
      closeIntro();
      driveTo(placeId);
      setParams({}, { replace: true });
    }
  }, [params, ready, driveTo, setParams, closeIntro]);
  // Arrival: select the place and pulse it once.
  useEffect(() => {
    if (arrivalSeq === seenArrival.current || parkedPlaceId === null) return;
    seenArrival.current = arrivalSeq;
    setArrivedPlaceId(parkedPlaceId);
    setSelectedPlaceId(parkedPlaceId);
  }, [arrivalSeq, parkedPlaceId]);

  // Moving lets the next arrival pulse again.
  useEffect(() => {
    if (moving) setArrivedPlaceId(null);
  }, [moving]);

  // Arrival order: the Keeper speaks first, then the voices play. Derived during render so the
  // ListenPanel sees the hold in the same commit as the new arrivalSeq.
  const holdQueue = keeperVoiceLive && arrivalSeq !== releasedArrival;
  useEffect(() => {
    if (arrivalSeq === releasedArrival) return;
    const timer = window.setTimeout(() => setReleasedArrival(arrivalSeq), KEEPER_HOLD_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [arrivalSeq, releasedArrival]);
  useEffect(() => {
    if (arrivalSeq === releasedArrival) return;
    if (!keeperVoiceLive) {
      setReleasedArrival(arrivalSeq);
      return;
    }
    if (keeperSpeaking) {
      keeperSpokeFor.current = arrivalSeq;
      return;
    }
    if (keeperSpokeFor.current !== arrivalSeq) return;
    const timer = window.setTimeout(() => setReleasedArrival(arrivalSeq), KEEPER_SILENCE_MS);
    return () => window.clearTimeout(timer);
  }, [arrivalSeq, releasedArrival, keeperVoiceLive, keeperSpeaking]);

  const listenPlaceId = parkedPlaceId ?? (moving ? drive.currentPlaceId : null);
  const listenPlace = placeById(listenPlaceId);
  const selectedPlace = placeById(selectedPlaceId);

  const onLeave = useCallback(
    (replyToId?: string) => {
      if (listenPlaceId === null) return;
      const q = new URLSearchParams({ place: listenPlaceId });
      if (replyToId) q.set('replyTo', replyToId);
      void navigate(`/leave?${q.toString()}`);
    },
    [listenPlaceId, navigate],
  );

  const selectFromList = (id: string) => {
    setSelectedPlaceId(id);
    setFocusPlaceId(id);
  };

  let body: JSX.Element;
  if (!ready) {
    const error = route.error ?? places.error;
    body = <p className="drv-quiet">{error ? error.message : 'Loading the road.'}</p>;
  } else if (listenPlace) {
    body = (
      <>
        {selectedPlace && selectedPlace.id !== listenPlace.id && (
          <div className="drv-aside drv-slide">
            <p className="drv-aside__text">
              {selectedPlace.name}, {distanceInWords(selectedPlace, mile).toLowerCase()}
            </p>
            <button type="button" className="drv-link" onClick={() => driveTo(selectedPlace.id)}>
              Drive there
            </button>
            <button type="button" className="drv-link" onClick={() => setSelectedPlaceId(null)}>
              Close
            </button>
          </div>
        )}
        <ListenPanel
          placeId={listenPlace.id}
          parked={!moving && parkedPlaceId === listenPlace.id}
          arrivalSeq={arrivalSeq}
          holdQueue={holdQueue}
          onLeave={onLeave}
        />
      </>
    );
  } else {
    const preview = selectedPlace ?? nextPlaceAfter(sortedPlaces, mile);
    const previewThemes = preview ? themesInWords(preview.themes) : null;
    body = (
      <section className="drv-road" aria-labelledby="drv-road-title">
        <h2 id="drv-road-title" className="drv-section-title">
          On the road
        </h2>
        {preview && (
          <div key={preview.id} className="drv-preview drv-slide">
            <h3 className="drv-preview__name">{preview.name}</h3>
            <p className="drv-preview__facts">
              {selectedPlace
                ? distanceInWords(preview, mile)
                : `Next, ${distanceInWords(preview, mile).toLowerCase()}`}
              . {countsInWords(preview)}.
            </p>
            {previewThemes && <p className="drv-preview__themes">{previewThemes}</p>}
            <div className="drv-actions">
              <button
                type="button"
                className="gm-btn gm-btn--secondary gm-btn--small"
                onClick={() => driveTo(preview.id)}
              >
                Drive here
              </button>
              {selectedPlace && (
                <button type="button" className="drv-link" onClick={() => setSelectedPlaceId(null)}>
                  Show the next place
                </button>
              )}
            </div>
          </div>
        )}
        <h3 className="drv-list-title">Every place on this road</h3>
        {sortedPlaces.length === 0 ? <p className="drv-quiet">No places on this road yet.</p> : null}
        <ul className="drv-places">
          {sortedPlaces.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="drv-place"
                onClick={() => driveTo(p.id)}
                aria-label={`Drive to ${p.name}`}
              >
                <span className="drv-place__name">{p.name}</span>
                <span className="drv-place__meta">
                  {distanceInWords(p, mile)}, {countsInWords(p).toLowerCase()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <div className="drv-page">
      <AppHeader />
      <main className="drv-body">
        <div className="drv-map">
          {route.data && (
            <RouteMap
              className="drv-map__canvas"
              route={route.data}
              places={sortedPlaces}
              selectedPlaceId={selectedPlaceId}
              onSelectPlace={setSelectedPlaceId}
              car={ready ? { position: drive.position, bearing: drive.bearing } : null}
              arrivedPlaceId={arrivedPlaceId}
              focusPlaceId={focusPlaceId}
              followCar={moving}
            />
          )}
          <div className="drv-map__tools">
            <DemoPanel />
            <button
              type="button"
              className="gm-btn gm-btn--secondary gm-btn--small"
              onClick={() => setIntroOpen(true)}
            >
              How it works
            </button>
          </div>
          {route.data && ready && (
            <TripBar
              route={route.data}
              places={sortedPlaces}
              mile={mile}
              moving={moving}
              started={started}
              speed={drive.speed}
              onSetSpeed={drive.setSpeed}
              onToggleDrive={moving ? stop : start}
              onDriveTo={driveTo}
            />
          )}
        </div>
        <aside className="drv-rail" aria-label="Your drive">
          <div className="drv-keeper">
            <KeeperPanel
              scope="drive"
              placeId={parkedPlaceId}
              driveEvent={driveEvent}
              onShowPlace={selectFromList}
              onSpeakingChange={setKeeperSpeaking}
              onVoiceLiveChange={setKeeperVoiceLive}
            />
          </div>
          <div className="drv-rail__body">{body}</div>
        </aside>
      </main>
      {introOpen && <Intro onStart={startFromIntro} onClose={closeIntro} />}
    </div>
  );
}
