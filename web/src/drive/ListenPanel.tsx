import { Fragment, useEffect } from 'react';
import type { JSX } from 'react';
import { firstSentence } from '@ghostmile/shared';
import type { GhostView, Lifetime, PlaceDetail } from '@ghostmile/shared';
import { usePlaceDetail } from '../lib/data.ts';
import { usePlayer } from '../lib/player.tsx';
import { useTraveler } from '../lib/traveler.tsx';
import { Mark } from '../archive/Mark.tsx';
import { countInWords, dateInWords, durationInWords, gapInWords, languageName } from '../archive/format.ts';
import { buildArrivalQueue } from './arrivalQueue.ts';
import './ListenPanel.css';

export interface ListenPanelProps {
  placeId: string;
  parked: boolean;
  arrivalSeq: number;
  /** While true, a new arrival waits (the Keeper speaks first); the queue starts once it turns false. */
  holdQueue: boolean;
  keeperSpeaking: boolean;
  isKeeperSpeaking(): boolean;
  onLeave(replyToId?: string): void;
}

/** The last arrival whose queue was started; survives remounts so returning to the road does not replay it. */
let startedArrivalSeq = 0;

const LIFETIME_WORDS: Record<Lifetime, string> = {
  ephemeral: 'for a day',
  echo: 'for a month',
  memory: 'kept forever',
};

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "4 voices were left here. One is a conversation across 3 years." */
function summaryLine({ threads }: PlaceDetail): string {
  const total = threads.reduce((n, t) => n + t.ghosts.length, 0);
  if (total === 0) return 'No one has left a voice here yet.';
  const sentences = [`${capitalize(countInWords(total))} ${total === 1 ? 'voice was' : 'voices were'} left here.`];

  const conversations = threads.filter((t) => t.ghosts.length > 1);
  if (conversations.length === 1) {
    const t = conversations[0]!;
    const span = durationInWords(t.ghosts[0]!.createdAt, t.ghosts[t.ghosts.length - 1]!.createdAt);
    sentences.push(span ? `One is a conversation across ${span}.` : 'One is a conversation.');
  } else if (conversations.length > 1) {
    sentences.push(`${capitalize(countInWords(conversations.length))} are conversations.`);
  }

  const sealed = threads.reduce((n, t) => n + t.ghosts.filter((g) => g.state === 'sealed').length, 0);
  if (sealed > 0) sentences.push(`${capitalize(countInWords(sealed))} ${sealed === 1 ? 'is' : 'are'} still sealed.`);
  return sentences.join(' ');
}

function stateWords(g: GhostView): string {
  if (g.state === 'faded') return 'Faded';
  if (g.state === 'sealed' && g.sealedUntil) return `Sealed until ${dateInWords(g.sealedUntil)}`;
  return capitalize(LIFETIME_WORDS[g.lifetime]);
}

/** "Left 15 September 2024, kept forever, in Spanish" */
function nowMeta(g: GhostView): string {
  const parts = [`Left ${dateInWords(g.createdAt)}`, LIFETIME_WORDS[g.lifetime]];
  if (g.language !== 'eng') parts.push(`in ${languageName(g.language)}`);
  return parts.join(', ');
}

export function ListenPanel({
  placeId, parked, arrivalSeq, holdQueue, keeperSpeaking, isKeeperSpeaking, onLeave,
}: ListenPanelProps): JSX.Element {
  const detail = usePlaceDetail(placeId);
  const player = usePlayer();
  const { heard } = useTraveler();
  const data = detail.data?.place.id === placeId ? detail.data : undefined;

  const { playQueue } = player;
  useEffect(() => {
    if (holdQueue || keeperSpeaking || isKeeperSpeaking() || !parked || arrivalSeq <= 0
      || arrivalSeq === startedArrivalSeq || !data) return;
    startedArrivalSeq = arrivalSeq;
    const queue = buildArrivalQueue(data, heard);
    if (queue.length > 0) playQueue(queue);
    // `heard` is read at arrival time only: hearing voices must not rebuild the queue.
  }, [holdQueue, keeperSpeaking, isKeeperSpeaking, parked, arrivalSeq, data, playQueue]);

  if (!data) {
    return (
      <section className="lst" aria-busy={detail.loading}>
        {detail.error ? (
          <>
            <p className="lst-note" role="alert">{detail.error.message}</p>
            <button type="button" className="gm-btn gm-btn--secondary gm-btn--small" onClick={detail.reload}>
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
  const queuedIds = player.queue.map((g) => g.id);
  const anyOpen = threads.some((t) => t.ghosts.some((g) => g.state === 'open'));
  const playBlocked = holdQueue || keeperSpeaking;

  function status(g: GhostView): string {
    if (g.state !== 'open') return stateWords(g);
    if (current?.id === g.id) return 'Playing';
    const at = queuedIds.indexOf(g.id);
    if (at === 0) return 'Up next';
    if (at > 0) return 'Coming up';
    if (heard.has(g.id)) return 'Heard';
    return 'Not heard yet';
  }

  return (
    <section className="lst" aria-labelledby="lst-name">
      <header className="lst-head">
        <h2 id="lst-name" className="lst-name">{place.name}</h2>
        <p className="lst-summary">{summaryLine(data)}</p>
      </header>

      {current ? (
        <section className="lst-now" aria-labelledby="lst-now-title" aria-live="polite">
          <h3 id="lst-now-title" className="lst-label">Now playing</h3>
          {current.transcript !== null ? (
            <blockquote className="lst-voice">{current.transcript}</blockquote>
          ) : null}
          <p className="lst-meta">{nowMeta(current)}</p>
          <div className="lst-progress" aria-hidden="true">
            <span
              key={`${current.id}-${player.startedAt ?? 0}`}
              className="lst-progress-fill"
              style={{ animationDuration: `${player.durationSec}s` }}
            />
          </div>
          <div className="lst-now-actions">
            <button type="button" className="gm-btn gm-btn--secondary gm-btn--small" onClick={player.skip}>
              Skip
            </button>
            <button type="button" className="lst-link" onClick={player.stop}>
              Stop listening
            </button>
          </div>
        </section>
      ) : null}

      {threads.length > 0 ? (
        <section className="lst-voices" aria-labelledby="lst-voices-title">
          <h3 id="lst-voices-title" className="lst-label">Voices here</h3>
          <ul className="lst-threads">
            {threads.map((thread) => (
              <li key={thread.id} className="lst-thread">
                <ul className="lst-rows">
                  {thread.ghosts.map((g, i) => {
                    const prev = i > 0 ? thread.ghosts[i - 1] : undefined;
                    const open = g.state === 'open';
                    const playing = current?.id === g.id;
                    const excerpt = open && !playing && heard.has(g.id) && g.transcript !== null
                      ? firstSentence(g.transcript)
                      : null;
                    return (
                      <Fragment key={g.id}>
                        {prev ? (
                          <li className="lst-gap" aria-hidden="true">
                            {capitalize(gapInWords(prev.createdAt, g.createdAt))}
                          </li>
                        ) : null}
                        <li
                          className={[
                            'lst-row',
                            prev ? 'lst-row--reply' : '',
                            open ? '' : 'lst-row--closed',
                            playing ? 'lst-row--playing' : '',
                          ].filter(Boolean).join(' ')}
                          aria-current={playing ? 'true' : undefined}
                        >
                          <Mark lifetime={g.lifetime} state={g.state} />
                          <div className="lst-row-body">
                            <p className="lst-row-line">
                              <span className="lst-date">
                                {prev ? 'Reply, ' : ''}{dateInWords(g.createdAt)}
                              </span>
                              <span className="lst-status">{status(g)}</span>
                            </p>
                            {open ? (
                              <p className="lst-row-sub">
                                <span>
                                  {capitalize(LIFETIME_WORDS[g.lifetime])}
                                  {g.language !== 'eng' ? `, in ${languageName(g.language)}` : ''}
                                </span>
                                <span className="lst-row-actions">
                                  <button
                                    type="button"
                                    className="lst-link"
                                    disabled={playing || playBlocked}
                                    aria-describedby={playBlocked ? 'lst-play-note' : undefined}
                                    onClick={() => {
                                      if (!holdQueue && !isKeeperSpeaking()) void player.playOne(g);
                                    }}
                                  >
                                    Play
                                  </button>
                                  <button
                                    type="button"
                                    className="lst-link"
                                    disabled={!parked}
                                    aria-describedby={parked ? undefined : 'lst-answer-note'}
                                    onClick={() => onLeave(g.id)}
                                  >
                                    Answer
                                  </button>
                                </span>
                              </p>
                            ) : null}
                            {excerpt ? <p className="lst-excerpt">{excerpt}</p> : null}
                          </div>
                        </li>
                      </Fragment>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          {anyOpen && playBlocked ? (
            <p id="lst-play-note" className="lst-note" role="status">
              {holdQueue ? 'The Keeper goes first. Recordings will play afterward.' : 'Wait for the Keeper to finish speaking.'}
            </p>
          ) : null}
          {anyOpen && !parked ? (
            <p id="lst-answer-note" className="lst-note">Stop the car to answer</p>
          ) : null}
        </section>
      ) : null}

      <footer className="lst-foot">
        <button
          type="button"
          className="gm-btn gm-btn--secondary"
          disabled={!parked}
          aria-describedby={parked ? undefined : 'lst-leave-note'}
          onClick={() => onLeave()}
        >
          Leave a voice here
        </button>
        {parked ? null : (
          <p id="lst-leave-note" className="lst-note">Stop the car to leave a voice</p>
        )}
      </footer>
    </section>
  );
}
