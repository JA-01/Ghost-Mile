import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { PlaceSummary } from '@ghostmile/shared';
import { AppHeader } from '../ui/AppHeader.tsx';
import { RouteMap } from '../ui/RouteMap.tsx';
import { usePlaces, useRoute } from '../lib/data.ts';
import { Mark } from '../archive/Mark.tsx';
import { KeeperPanel } from '../keeper/KeeperPanel.tsx';
import { useDrive } from './drive-state.tsx';
import { ListenPanel } from './ListenPanel.tsx';
import { DemoPanel } from './DemoPanel.tsx';
import './DrivePage.css';

function themesInWords(themes: readonly string[]): string {
  const text = themes.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Counts({ place }: { place: PlaceSummary }): JSX.Element {
  const { open, sealed } = place.counts;
  return (
    <span className="drv-counts">
      <span className="drv-count">
        <Mark lifetime="memory" state="open" size={12} />
        {open} open
      </span>
      {sealed > 0 && (
        <span className="drv-count">
          <Mark lifetime="memory" state="sealed" size={12} />
          {sealed} sealed
        </span>
      )}
    </span>
  );
}

export function DrivePage(): JSX.Element {
  const drive = useDrive();
  const route = useRoute();
  const places = usePlaces();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [focusPlaceId, setFocusPlaceId] = useState<string | null>(null);
  const [keeperPlaceId, setKeeperPlaceId] = useState<string | null>(null);
  const [arrivedPlaceId, setArrivedPlaceId] = useState<string | null>(null);
  const seenArrival = useRef(drive.arrivalSeq);
  const handledQuery = useRef<string | null>(null);

  const sortedPlaces = useMemo(
    () => (places.data ? [...places.data].sort((a, b) => a.mile - b.mile) : []),
    [places.data],
  );
  const placeById = useCallback(
    (id: string | null) => (id === null ? undefined : sortedPlaces.find((p) => p.id === id)),
    [sortedPlaces],
  );

  const { ready, driveTo, moving, arrivalSeq, parkedPlaceId } = drive;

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
      driveTo(placeId);
      setParams({}, { replace: true });
    }
  }, [params, ready, driveTo, setParams]);
  // Arrival: select the place and pulse it once.
  useEffect(() => {
    if (arrivalSeq === seenArrival.current || parkedPlaceId === null) return;
    seenArrival.current = arrivalSeq;
    setArrivedPlaceId(parkedPlaceId);
    setSelectedPlaceId(parkedPlaceId);
  }, [arrivalSeq, parkedPlaceId]);

  // Moving closes the Keeper and lets the next arrival pulse again.
  useEffect(() => {
    if (!moving) return;
    setKeeperPlaceId(null);
    setArrivedPlaceId(null);
  }, [moving]);

  const listenPlaceId = parkedPlaceId ?? (moving ? drive.currentPlaceId : null);
  const listenPlace = placeById(listenPlaceId);
  const parkedPlace = placeById(parkedPlaceId);
  const selectedPlace = placeById(selectedPlaceId);
  const keeperOpen = keeperPlaceId !== null && keeperPlaceId === parkedPlaceId;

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

  const mileText = drive.mile.toFixed(1);
  let status: JSX.Element;
  if (!ready) {
    const error = route.error ?? places.error;
    status = <p className="drv-status">{error ? error.message : 'Loading the road.'}</p>;
  } else if (moving) {
    status = (
      <p className="drv-status">
        Driving, mile <span className="drv-mile">{mileText}</span>
      </p>
    );
  } else if (parkedPlace) {
    status = (
      <p className="drv-status">
        Parked at {parkedPlace.name}, mile <span className="drv-mile">{mileText}</span>
      </p>
    );
  } else {
    status = (
      <p className="drv-status">
        Parked at mile <span className="drv-mile">{mileText}</span>
      </p>
    );
  }

  const summary = selectedPlace && selectedPlace.id !== listenPlace?.id && (
    <section className="drv-summary drv-slide" aria-labelledby="drv-summary-name">
      <h2 id="drv-summary-name" className="drv-summary__name">
        {selectedPlace.name}
      </h2>
      <p className="drv-summary__mile">
        Mile <span className="drv-mile">{selectedPlace.mile.toFixed(1)}</span>
      </p>
      <Counts place={selectedPlace} />
      {selectedPlace.themes.length > 0 && (
        <p className="drv-summary__themes">{themesInWords(selectedPlace.themes)}</p>
      )}
      <div className="drv-actions">
        <button
          type="button"
          className="gm-btn gm-btn--secondary"
          onClick={() => driveTo(selectedPlace.id)}
        >
          Drive here
        </button>
        <button type="button" className="drv-link" onClick={() => setSelectedPlaceId(null)}>
          {listenPlace ? 'Close' : 'All places'}
        </button>
      </div>
    </section>
  );

  let body: JSX.Element | null = null;
  if (!ready) {
    body = null;
  } else if (listenPlace) {
    body = (
      <>
        {summary}
        {keeperOpen && (
          <div className="drv-slide">
            <KeeperPanel
              scope="place"
              placeId={listenPlace.id}
              onShowPlace={selectFromList}
              onClose={() => setKeeperPlaceId(null)}
            />
          </div>
        )}
        <ListenPanel
          placeId={listenPlace.id}
          parked={!moving && parkedPlaceId === listenPlace.id}
          arrivalSeq={arrivalSeq}
          onAskKeeper={() => setKeeperPlaceId(listenPlace.id)}
          onLeave={onLeave}
        />
      </>
    );
  } else if (summary) {
    body = summary;
  } else {
    body = (
      <section className="drv-idle" aria-label="Places on this road">
        <p className="drv-hint">Press Drive, or pick a place on the map.</p>
        <ul className="drv-places">
          {sortedPlaces.map((p) => (
            <li key={p.id}>
              <button type="button" className="drv-place" onClick={() => selectFromList(p.id)}>
                <span className="drv-place__name">{p.name}</span>
                <span className="drv-place__meta">
                  <span className="drv-mile">Mile {p.mile.toFixed(1)}</span>
                  <Counts place={p} />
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
          <DemoPanel />
        </div>
        <aside className="drv-rail" aria-label="Your drive">
          <div className="drv-rail__top">
            {status}
            {moving ? (
              <button type="button" className="gm-btn gm-btn--primary" onClick={drive.stop}>
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="gm-btn gm-btn--primary"
                onClick={drive.start}
                disabled={!ready}
              >
                Drive
              </button>
            )}
          </div>
          {body}
        </aside>
      </main>
    </div>
  );
}
