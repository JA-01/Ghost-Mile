import type { ReactNode } from 'react';
import type { ArchiveStats } from '@ghostmile/shared';
import { countInWords, dateInWords, languageName, monthYear } from './format.ts';
import './HeardFacts.css';

interface HeardFactsProps {
  stats: ArchiveStats;
  onSelectPlace?: (placeId: string) => void;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "English", "English and Japanese", "English, Japanese and Spanish". */
function joinInWords(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function HeardFacts({ stats, onSelectPlace }: HeardFactsProps) {
  const placeLink = (placeId: string, placeName: string): ReactNode =>
    onSelectPlace ? (
      <button type="button" className="arch-facts-place" onClick={() => onSelectPlace(placeId)}>
        {placeName}
      </button>
    ) : (
      placeName
    );

  const maxCount = stats.themes.reduce((max, t) => Math.max(max, t.count), 0);
  const { longestConversation: longest, oldestOpen, nextUnseal, fadingSoon, totals } = stats;
  const languages = totals.languages.map(languageName);

  const facts: { key: string; body: ReactNode }[] = [];
  if (longest) {
    const from = monthYear(longest.firstAt);
    const to = monthYear(longest.lastAt);
    facts.push({
      key: 'longest',
      body: (
        <>
          The longest conversation is at {placeLink(longest.placeId, longest.placeName)}: {countInWords(longest.voices)}{' '}
          {longest.voices === 1 ? 'voice' : 'voices'}, {from === to ? `in ${from}` : `${from} to ${to}`}.
        </>
      ),
    });
  }
  if (oldestOpen) {
    facts.push({
      key: 'oldest',
      body: (
        <>
          The oldest voice still open was left at {placeLink(oldestOpen.placeId, oldestOpen.placeName)} on{' '}
          {dateInWords(oldestOpen.createdAt)}.
        </>
      ),
    });
  }
  if (nextUnseal) {
    facts.push({
      key: 'unseal',
      body: (
        <>
          A sealed voice at {placeLink(nextUnseal.placeId, nextUnseal.placeName)} opens on{' '}
          {dateInWords(nextUnseal.sealedUntil)}.
        </>
      ),
    });
  }
  for (const item of fadingSoon) {
    facts.push({
      key: `fading-${item.ghostId}`,
      body: (
        <>
          A voice at {placeLink(item.placeId, item.placeName)} fades on {dateInWords(item.expiresAt)}.
        </>
      ),
    });
  }
  if (languages.length > 0) {
    facts.push({ key: 'languages', body: <>Voices in {joinInWords(languages)}.</> });
  }
  if (totals.conversations > 0) {
    facts.push({
      key: 'conversations',
      body:
        totals.conversations === 1 ? (
          <>One conversation, voices answering voices.</>
        ) : (
          <>{capitalize(countInWords(totals.conversations))} conversations, voices answering voices.</>
        ),
    });
  }

  if (stats.themes.length === 0 && facts.length === 0) return <></>;

  return (
    <section className="arch-facts" aria-label="What the archive holds">
      {stats.themes.length > 0 && (
        <div className="arch-facts-col">
          <h2 className="arch-facts-title">What the voices are about</h2>
          <ol className="arch-facts-themes">
            {stats.themes.map(({ theme, count }) => (
              <li key={theme} className="arch-facts-theme">
                <span className="arch-facts-theme-label">{capitalize(theme)}</span>
                <span className="arch-facts-track" aria-hidden="true">
                  <span className="arch-facts-bar" style={{ transform: `scaleX(${maxCount > 0 ? count / maxCount : 0})` }} />
                </span>
                <span className="arch-facts-count">{count}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {facts.length > 0 && (
        <div className="arch-facts-col">
          <h2 className="arch-facts-title">Along the road</h2>
          <ul className="arch-facts-list">
            {facts.map((fact) => (
              <li key={fact.key}>{fact.body}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
