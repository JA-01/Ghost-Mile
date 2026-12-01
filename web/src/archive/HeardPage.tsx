import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AppHeader } from '../ui/AppHeader.tsx';
import { KeeperPanel } from '../keeper/KeeperPanel.tsx';
import { usePlaces, useRoute, useStats } from '../lib/data.ts';
import { RoadInTime } from './RoadInTime.tsx';
import { HeardFacts } from './HeardFacts.tsx';
import { countInWords } from './format.ts';
import './HeardPage.css';

function summary(open: number, places: number): string {
  if (open === 0) return 'No voices are open on the road right now.';
  const voices = open === 1 ? 'One voice is' : `${countInWords(open)} voices are`;
  const where = places === 1 ? 'one place' : `${countInWords(places)} places`;
  const s = `${voices} open on the road, at ${where}.`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function HeardPage() {
  const navigate = useNavigate();
  const route = useRoute();
  const places = usePlaces();
  const stats = useStats();
  const [keeperOpen, setKeeperOpen] = useState(false);
  const toPlace = (id: string) => navigate(`/archive?place=${id}`);
  const error = route.error ?? places.error ?? stats.error;

  return (
    <div className="arch-heard">
      <AppHeader />
      <main className="arch-heard-main">
        <h1 className="arch-heard-title">What the Keeper heard</h1>
        {route.data && places.data && stats.data ? (
          <>
            <p className="arch-heard-lede">{summary(stats.data.totals.open, stats.data.totals.places)}</p>
            <section className="arch-heard-chart" aria-label="The road in time">
              <RoadInTime
                stats={stats.data}
                places={places.data}
                routeLengthMiles={route.data.lengthMiles}
                onSelectPlace={toPlace}
              />
            </section>
            <HeardFacts stats={stats.data} onSelectPlace={toPlace} />
            <div className="arch-heard-keeper">
              {keeperOpen ? (
                <KeeperPanel scope="road" onShowPlace={toPlace} onClose={() => setKeeperOpen(false)} />
              ) : (
                <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setKeeperOpen(true)}>
                  Ask the Keeper about the road
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="arch-heard-status" role={error ? 'alert' : 'status'}>
            {error ? `The road could not be loaded. ${error.message}` : 'Loading what the Keeper heard…'}
          </p>
        )}
        <p className="arch-heard-footer">
          The voices on this demo road were written for the demo. Voices you leave are real.
        </p>
      </main>
    </div>
  );
}
