import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AppHeader } from '../ui/AppHeader.tsx';
import { RouteMap } from '../ui/RouteMap.tsx';
import { KeeperPanel } from '../keeper/KeeperPanel.tsx';
import { usePlaces, useRoute, useStats } from '../lib/data.ts';
import { AtlasRail } from './AtlasRail.tsx';
import './AtlasPage.css';

export function AtlasPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const route = useRoute();
  const places = usePlaces();
  const stats = useStats();
  const rawPlaceId = params.get('place');
  const selectedPlaceId = rawPlaceId && rawPlaceId.trim() !== '' ? rawPlaceId : null;
  const [focusPlaceId, setFocusPlaceId] = useState<string | null>(selectedPlaceId);
  const [keeperOpen, setKeeperOpen] = useState(false);

  const select = useCallback(
    (id: string | null) => {
      setParams(id ? { place: id } : {}, { replace: true });
      setFocusPlaceId(id);
    },
    [setParams],
  );

  const error = route.error ?? places.error ?? stats.error;
  const ready = route.data && places.data && stats.data;

  return (
    <div className="arch-atlas">
      <AppHeader />
      <main className="arch-atlas-body">
        {ready ? (
          <>
            <div className="arch-atlas-map">
              <RouteMap
                route={route.data!}
                places={places.data!}
                selectedPlaceId={selectedPlaceId}
                focusPlaceId={focusPlaceId}
                onSelectPlace={(id) => select(id)}
                className="arch-atlas-mapcanvas"
              />
              <button
                type="button"
                className="gm-btn gm-btn--secondary arch-atlas-ask"
                onClick={() => setKeeperOpen(true)}
              >
                Ask the Keeper about the road
              </button>
              {keeperOpen && (
                <div className="arch-atlas-keeper">
                  <KeeperPanel
                    scope="road"
                    onShowPlace={(id) => select(id)}
                    onClose={() => setKeeperOpen(false)}
                  />
                </div>
              )}
            </div>
            <AtlasRail
              routeName={route.data!.name}
              stats={stats.data!}
              places={places.data!}
              selectedPlaceId={selectedPlaceId}
              onSelectPlace={select}
              onDriveHere={(id) => navigate(`/?place=${id}&drive=1`)}
            />
          </>
        ) : (
          <p className="arch-atlas-status" role={error ? 'alert' : 'status'}>
            {error ? `The road could not be loaded. ${error.message}` : 'Loading the road…'}
          </p>
        )}
      </main>
    </div>
  );
}
