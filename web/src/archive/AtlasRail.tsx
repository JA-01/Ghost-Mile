import type { ArchiveStats, PlaceSummary } from '@ghostmile/shared';
import { countInWords, dateInWords } from './format.ts';
import { Mark } from './Mark.tsx';
import './AtlasRail.css';

interface AtlasRailProps {
  stats: ArchiveStats;
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  onSelectPlace: (placeId: string | null) => void;
  onDriveHere: (placeId: string) => void;
}

/** Miles to at most one decimal: 0, 25.4, 50, 89.1. */
function mileText(mile: number): string {
  return String(Math.round(mile * 10) / 10);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Seventeen voices are on this road at six places. One is sealed." */
function totalsSentence(totals: ArchiveStats['totals']): string {
  const voices = totals.open + totals.sealed;
  if (voices === 0) return 'No voices are on this road yet.';
  const where = totals.places === 1 ? 'one place' : `${countInWords(totals.places)} places`;
  const parts = [
    voices === 1
      ? `One voice is on this road at ${where}.`
      : `${capitalize(countInWords(voices))} voices are on this road at ${where}.`,
  ];
  if (totals.sealed > 0) {
    parts.push(totals.sealed === 1 ? 'One is sealed.' : `${capitalize(countInWords(totals.sealed))} are sealed.`);
  }
  if (totals.faded > 0) {
    parts.push(
      totals.faded === 1 ? 'One more has faded.' : `${capitalize(countInWords(totals.faded))} more have faded.`,
    );
  }
  return parts.join(' ');
}

/** "3 open, 1 sealed"; zero states left out. */
function countsInWords(counts: PlaceSummary['counts']): string {
  const parts: string[] = [];
  if (counts.open > 0) parts.push(`${counts.open} open`);
  if (counts.sealed > 0) parts.push(`${counts.sealed} sealed`);
  if (counts.faded > 0) parts.push(`${counts.faded} faded`);
  return parts.join(', ');
}

function CountGlyphs({ counts }: { counts: PlaceSummary['counts'] }) {
  return (
    <span className="arch-rail-glyphs">
      <span className="arch-rail-glyph">
        <span aria-hidden="true" className="arch-rail-glyph-mark">
          <Mark lifetime="memory" state="open" size={12} />
        </span>
        {counts.open}
        <span className="arch-rail-sr"> open</span>
      </span>
      {counts.sealed > 0 && (
        <span className="arch-rail-glyph">
          <span aria-hidden="true" className="arch-rail-glyph-mark">
            <Mark lifetime="memory" state="sealed" size={12} />
          </span>
          {counts.sealed}
          <span className="arch-rail-sr"> sealed</span>
        </span>
      )}
      {counts.faded > 0 && (
        <span className="arch-rail-glyph">
          <span aria-hidden="true" className="arch-rail-glyph-mark">
            <Mark lifetime="memory" state="faded" size={12} />
          </span>
          {counts.faded}
          <span className="arch-rail-sr"> faded</span>
        </span>
      )}
    </span>
  );
}

function RoadOverview({
  stats,
  places,
  onSelectPlace,
  onDriveHere,
}: Omit<AtlasRailProps, 'selectedPlaceId'>) {
  const ordered = [...places].sort((a, b) => a.mile - b.mile);
  const fragment = stats.fragment;

  return (
    <div className="arch-rail-panel">
      <header className="arch-rail-section">
        <h2 className="arch-rail-title">Route 66, Seligman to Kingman</h2>
        <p className="arch-rail-lede">{totalsSentence(stats.totals)}</p>
      </header>

      {fragment && (
        <section className="arch-rail-section" aria-label="A sentence from the road">
          <figure className="arch-rail-fragment">
            <blockquote className="arch-rail-quote">
              <p>“{fragment.text}”</p>
            </blockquote>
            <figcaption className="arch-rail-caption">
              {fragment.placeName}, mile <span className="arch-rail-num">{mileText(fragment.mile)}</span>,{' '}
              {dateInWords(fragment.createdAt)}
            </figcaption>
          </figure>
          <button type="button" className="arch-rail-primary" onClick={() => onDriveHere(fragment.placeId)}>
            Drive here
          </button>
          <p className="arch-rail-quiet">One sentence a day. You hear the rest only on the road.</p>
        </section>
      )}

      {ordered.length > 0 && (
        <section className="arch-rail-section" aria-labelledby="arch-rail-places">
          <h3 id="arch-rail-places" className="arch-rail-subtitle">
            Places on the road
          </h3>
          <ul className="arch-rail-places">
            {ordered.map((place) => (
              <li key={place.id}>
                <button type="button" className="arch-rail-place" onClick={() => onSelectPlace(place.id)}>
                  <span className="arch-rail-place-name">{place.name}</span>
                  <span className="arch-rail-place-mile">
                    Mile <span className="arch-rail-num">{mileText(place.mile)}</span>
                  </span>
                  <CountGlyphs counts={place.counts} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="arch-rail-footer">
        <p>The voices on this demo road were written for the demo.</p>
      </footer>
    </div>
  );
}

function PlacePanel({
  place,
  onSelectPlace,
  onDriveHere,
}: {
  place: PlaceSummary;
  onSelectPlace: (placeId: string | null) => void;
  onDriveHere: (placeId: string) => void;
}) {
  const { counts } = place;
  const summary = countsInWords(counts);

  return (
    <div className="arch-rail-panel">
      <div className="arch-rail-section">
        <button type="button" className="arch-rail-secondary" onClick={() => onSelectPlace(null)}>
          Whole road
        </button>
      </div>

      <header className="arch-rail-section">
        <h2 className="arch-rail-title">{place.name}</h2>
        <p className="arch-rail-mile">
          Mile <span className="arch-rail-num">{mileText(place.mile)}</span>
        </p>
      </header>

      <section className="arch-rail-section" aria-label="Voices here">
        {summary === '' ? (
          <p className="arch-rail-lede">No voices are here yet. You could leave the first.</p>
        ) : (
          <ul className="arch-rail-states">
            {counts.open > 0 && (
              <li>
                <span aria-hidden="true" className="arch-rail-glyph-mark">
                  <Mark lifetime="memory" state="open" size={14} />
                </span>
                {counts.open} open
              </li>
            )}
            {counts.sealed > 0 && (
              <li>
                <span aria-hidden="true" className="arch-rail-glyph-mark">
                  <Mark lifetime="memory" state="sealed" size={14} />
                </span>
                {counts.sealed} sealed
              </li>
            )}
            {counts.faded > 0 && (
              <li>
                <span aria-hidden="true" className="arch-rail-glyph-mark">
                  <Mark lifetime="memory" state="faded" size={14} />
                </span>
                {counts.faded} faded
              </li>
            )}
          </ul>
        )}

        {place.themes.length > 0 && (
          <div className="arch-rail-themes">
            <h3 className="arch-rail-subtitle">What voices here are about</h3>
            <ul>
              {place.themes.map((theme) => (
                <li key={theme}>{capitalize(theme)}</li>
              ))}
            </ul>
          </div>
        )}

        {place.lastActivityAt && (
          <p className="arch-rail-quiet">Last voice left {dateInWords(place.lastActivityAt)}</p>
        )}
      </section>

      <section className="arch-rail-section">
        <button type="button" className="arch-rail-primary" onClick={() => onDriveHere(place.id)}>
          Drive here
        </button>
        <p className="arch-rail-quiet">You hear these voices only when you reach this place.</p>
      </section>
    </div>
  );
}

export function AtlasRail({ stats, places, selectedPlaceId, onSelectPlace, onDriveHere }: AtlasRailProps) {
  const selected = selectedPlaceId === null ? undefined : places.find((p) => p.id === selectedPlaceId);

  return (
    <aside className="arch-rail" aria-label={selected ? selected.name : 'The road'}>
      {selected ? (
        <PlacePanel key={selected.id} place={selected} onSelectPlace={onSelectPlace} onDriveHere={onDriveHere} />
      ) : (
        <RoadOverview key="road" stats={stats} places={places} onSelectPlace={onSelectPlace} onDriveHere={onDriveHere} />
      )}
    </aside>
  );
}
