import { Fragment, useEffect } from 'react';
import type { JSX } from 'react';
import { LIFETIME_LABEL, firstSentence } from '@ghostmile/shared';
import type { GhostView, PlaceSummary } from '@ghostmile/shared';
import { usePlaceDetail } from '../lib/data.ts';
import { usePlayer } from '../lib/player.tsx';
import { useTraveler } from '../lib/traveler.tsx';
import { Mark } from '../archive/Mark.tsx';
import { countInWords, dateInWords, gapInWords, languageName } from '../archive/format.ts';
import { buildArrivalQueue } from './arrivalQueue.ts';
import './ListenPanel.css';

export interface ListenPanelProps {
  placeId: string;
  parked: boolean;
  arrivalSeq: number;
  onAskKeeper(): void;
  onLeave(replyToId?: string): void;
}

/** The last arrival whose queue was started; survives remounts so returning to the road does not replay it. */
let startedArrivalSeq = 0;

function lifetimeLabel(g: GhostView): string {
  if (g.state === 'faded') return 'Faded';
  if (g.state === 'sealed' && g.sealedUntil) return `Sealed until ${dateInWords(g.sealedUntil)}`;
  return LIFETIME_LABEL[g.lifetime];
}

function countsLine(counts: PlaceSummary['counts']): string {
  const parts = [`${countInWords(counts.open)} ${counts.open === 1 ? 'voice' : 'voices'} you can hear`];
  if (counts.sealed > 0) parts.push(`${countInWords(counts.sealed)} sealed`);
  if (counts.faded > 0) parts.push(`${countInWords(counts.faded)} faded`);
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function VoiceMeta({ ghost }: { ghost: GhostView }): JSX.Element {
  return (
    <p className="lst-meta">
      <span>{dateInWords(ghost.createdAt)}</span>
      <span>{lifetimeLabel(ghost)}</span>
      {ghost.state === 'open' && ghost.language !== 'eng' ? <span>{languageName(ghost.language)}</span> : null}
    </p>
  );
}

export function ListenPanel({ placeId, parked, arrivalSeq, onAskKeeper, onLeave }: ListenPanelProps): JSX.Element {
  const detail = usePlaceDetail(placeId);
  const player = usePlayer();
  const { heard } = useTraveler();
  const data = detail.data?.place.id === placeId ? detail.data : undefined;

  const { playQueue } = player;
  useEffect(() => {
    if (!parked || arrivalSeq <= 0 || arrivalSeq === startedArrivalSeq || !data) return;
    startedArrivalSeq = arrivalSeq;
    const queue = buildArrivalQueue(data, heard);
    if (queue.length > 0) playQueue(queue);
    // `heard` is read at arrival time only: hearing voices must not rebuild the queue.
  }, [parked, arrivalSeq, data, playQueue]);

  if (!data) {
    return (
      <section className="lst" aria-busy={detail.loading}>
        {detail.error ? (
          <>
            <p className="lst-note" role="alert">{detail.error.message}</p>
            <button type="button" className="gm-btn gm-btn--secondary" onClick={detail.reload}>
              Try again
            </button>
          </>
        ) : (
          <p className="lst-note">Listening for voices</p>
        )}
      </section>
    );
  }

  const { place, threads } = data;
  const current = player.current?.placeId === placeId ? player.current : null;

  return (
    <section className="lst" aria-labelledby="lst-name">
      <header className="lst-head">
        <h2 id="lst-name" className="lst-name">{place.name}</h2>
        <p className="lst-sub">
          <span className="lst-mile">mile {place.mile.toFixed(1)}</span>
          <span>{countsLine(place.counts)}</span>
        </p>
      </header>

      {current && current.transcript !== null ? (
        <div className="lst-now" aria-live="polite">
          <blockquote className="lst-voice">{current.transcript}</blockquote>
          <VoiceMeta ghost={current} />
          <div className="lst-progress" aria-hidden="true">
            <span
              key={`${current.id}-${player.startedAt ?? 0}`}
              className="lst-progress-fill"
              style={{ animationDuration: `${player.durationSec}s` }}
            />
          </div>
          <div className="lst-actions">
            <button type="button" className="gm-btn gm-btn--secondary" onClick={player.skip}>
              Skip
            </button>
            <button type="button" className="gm-btn gm-btn--secondary" onClick={player.stop}>
              Stop
            </button>
          </div>
        </div>
      ) : null}

      {threads.length === 0 ? (
        <p className="lst-note">No voices here yet. Park and leave the first.</p>
      ) : (
        <div className="lst-threads">
          {threads.map((thread) => (
            <div key={thread.id} className="lst-thread" role="list">
              {thread.ghosts.map((g, i) => {
                const prev = i > 0 ? thread.ghosts[i - 1] : undefined;
                const open = g.state === 'open';
                const playing = current?.id === g.id;
                const wasHeard = heard.has(g.id);
                const words = open && g.transcript !== null
                  ? playing ? g.transcript : wasHeard ? firstSentence(g.transcript) : null
                  : null;
                return (
                  <Fragment key={g.id}>
                    {prev ? (
                      <p className="lst-gap" aria-hidden="true">{gapInWords(prev.createdAt, g.createdAt)}</p>
                    ) : null}
                    <div className={`lst-row${open ? '' : ' lst-row--closed'}`} role="listitem">
                      <div className="lst-row-head">
                        <Mark lifetime={g.lifetime} state={g.state} />
                        <VoiceMeta ghost={g} />
                        {open && wasHeard ? <span className="lst-heard">Heard</span> : null}
                      </div>
                      {words !== null ? <p className="lst-words">{words}</p> : null}
                      {open ? (
                        <div className="lst-row-actions">
                          <button
                            type="button"
                            className="gm-btn gm-btn--secondary"
                            disabled={playing}
                            onClick={() => void player.playOne(g)}
                          >
                            {playing ? 'Playing' : 'Play'}
                          </button>
                          <button
                            type="button"
                            className="gm-btn gm-btn--secondary"
                            disabled={!parked}
                            title={parked ? undefined : 'Park to answer'}
                            onClick={() => onLeave(g.id)}
                          >
                            Answer
                          </button>
                          {parked ? null : <span className="lst-note">Park to answer</span>}
                        </div>
                      ) : null}
                    </div>
                  </Fragment>
                );
              })}
            </div>
          ))}
        </div>
      )}

      <footer className="lst-foot">
        <div className="lst-actions">
          <button
            type="button"
            className="gm-btn gm-btn--primary"
            disabled={!parked}
            aria-describedby={parked ? undefined : 'lst-park-note'}
            onClick={onAskKeeper}
          >
            Ask the Keeper
          </button>
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            disabled={!parked}
            aria-describedby={parked ? undefined : 'lst-park-note'}
            onClick={() => onLeave()}
          >
            Leave a voice here
          </button>
        </div>
        {parked ? null : (
          <p id="lst-park-note" className="lst-note">Park to ask the Keeper</p>
        )}
      </footer>
    </section>
  );
}
