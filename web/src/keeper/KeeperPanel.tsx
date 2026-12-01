import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  ConversationProvider,
  useConversation,
  useConversationClientTool,
} from '@elevenlabs/react';
import type { GhostState, PlaceDetail } from '@ghostmile/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { useArchiveVersion, usePlaces } from '../lib/data.ts';
import { useDemoClock } from '../lib/demo-clock.tsx';
import { usePlayer, type PlayResult } from '../lib/player.tsx';
import { useTraveler } from '../lib/traveler.tsx';
import { dateInWords } from '../archive/format.ts';
import { buildDynamicVariables } from './context.ts';
import './KeeperPanel.css';

export interface KeeperPanelProps {
  scope: 'place' | 'road' | 'drive';
  /** place scope: required. drive scope: the place the car is currently parked at, or null/undefined while driving. play_ghost and open_recorder use it at call time. */
  placeId?: string | null;
  /** drive scope: every new `seq` is sent to the Keeper as a hidden message "[drive] <text>" so it narrates; never shown as a traveler message. */
  driveEvent?: { seq: number; text: string } | null;
  onShowPlace?(placeId: string): void;
  onClose?(): void; // not used in drive scope (always on, no Close button)
}

interface LogEntry {
  id: number;
  role: 'keeper' | 'you' | 'note';
  text: string;
}

type PlayGhostResult =
  | ({ ok: true } & PlayResult)
  | { ok: false; reason: 'not_here' | Exclude<GhostState, 'open'> | 'unknown' };

const RECORDER_DELAY_MS = 1500;
const SPEAKING_WAIT_MS = 4000;
/** Drive scope keeps only the latest lines on screen. */
const DRIVE_LOG_LIMIT = 6;
const DRIVE_MARKER = '[drive]';

function describeFailure(error: unknown, retry: string): string {
  if (error instanceof ApiRequestError) {
    return error.status === 502 ? 'The Keeper is not set up yet.' : error.message;
  }
  return `The Keeper could not be reached. ${retry}`;
}

/** The Keeper: a text (or voice) conversation about one place, the whole road, or the drive. */
export function KeeperPanel(props: KeeperPanelProps) {
  return (
    <ConversationProvider>
      <KeeperConversation {...props} />
    </ConversationProvider>
  );
}

function KeeperConversation({ scope, placeId, driveEvent, onShowPlace, onClose }: KeeperPanelProps) {
  const drive = scope === 'drive';
  const clock = useDemoClock();
  const { version } = useArchiveVersion();
  const places = usePlaces();
  const player = usePlayer();
  const { heard } = useTraveler();
  const navigate = useNavigate();

  const [voice, setVoice] = useState(!drive && import.meta.env.VITE_VOICE === 'true');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [starting, setStarting] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [draft, setDraft] = useState('');
  const [showEarlier, setShowEarlier] = useState(false);

  const nextId = useRef(0);
  const pendingSent = useRef<string[]>([]);
  const details = useRef<PlaceDetail[]>([]);
  const recorderTimer = useRef<number | undefined>(undefined);
  const speaking = useRef(false);
  const muted = useRef(false);
  const logRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const placeIdRef = useRef(placeId);
  const sessionsStarted = useRef(0);
  const sentSeq = useRef<number | null>(null);
  const pendingDrive = useRef<string | null>(null);
  const resumeHere = useRef(false);

  const retry = drive ? 'Reconnect to try again.' : 'Close and ask again.';
  const lostConnection = `The Keeper lost the connection. ${retry}`;

  const append = useCallback(
    (role: LogEntry['role'], text: string) => {
      setLog((prev) => {
        const next = [...prev, { id: nextId.current++, role, text }];
        return drive ? next.slice(-DRIVE_LOG_LIMIT) : next;
      });
    },
    [drive],
  );

  const conversation = useConversation({
    onConnect: () => {
      setConnected(true);
      setStarting(false);
    },
    onMessage: ({ role, message }) => {
      const text = message.trim();
      if (!text) return;
      if (role === 'agent') {
        setAwaitingReply(false);
        append('keeper', text);
        return;
      }
      // Drive events are the app talking, not the traveler.
      if (text.startsWith(DRIVE_MARKER)) return;
      // Typed messages are logged on send; skip their echo.
      const echo = pendingSent.current.indexOf(text);
      if (echo >= 0) pendingSent.current.splice(echo, 1);
      else append('you', text);
    },
    onDisconnect: (details) => {
      setAwaitingReply(false);
      if (details.reason === 'error') setFailure(lostConnection);
    },
  });
  const { status, isSpeaking, isMuted, setMuted, endSession, startSession, sendUserMessage } =
    conversation;

  useEffect(() => {
    speaking.current = isSpeaking;
  }, [isSpeaking]);
  useEffect(() => {
    muted.current = isMuted;
  }, [isMuted]);
  useEffect(() => {
    placeIdRef.current = placeId;
  }, [placeId]);

  // Place and road scope start once, with the values of the first render that has the places.
  // Drive scope also restarts when the demo date or the archive changes, or on Reconnect.
  const placeList = places.data;
  const placesReady = placeList !== undefined;
  const sessionKey = drive ? `${clock.now}|${version}|${attempt}` : '';
  useEffect(() => {
    if (!placeList) return;
    const abort = new AbortController();
    const now = clock.now;
    void (async () => {
      if (drive) {
        endSession();
        setFailure(null);
        setStarting(true);
      }
      try {
        const [allDetails, session] = await Promise.all([
          Promise.all(placeList.map((p) => api.place(p.id, now, abort.signal))),
          api.keeperSession(now, abort.signal),
        ]);
        if (abort.signal.aborted) return;
        details.current = allDetails;
        const detail =
          scope === 'place' ? allDetails.find((d) => d.place.id === placeId) : undefined;
        if (scope === 'place' && !detail) {
          setFailure('This place is not in the archive.');
          return;
        }
        const known = drive ? allDetails : detail ? [detail] : [];
        const visible = new Set(known.flatMap((d) => d.threads.flatMap((t) => t.ghosts.map((g) => g.id))));
        const dynamicVariables = buildDynamicVariables({
          scope,
          detail,
          allDetails,
          justHeard: [...heard].filter((id) => visible.has(id)),
          nowIso: now,
          restart: sessionsStarted.current > 0,
        });
        if (!drive && session.mode === 'voice' && session.conversationToken) {
          setVoice(true);
          sessionsStarted.current += 1;
          startSession({
            conversationToken: session.conversationToken,
            connectionType: 'webrtc',
            dynamicVariables,
            stripAudioTags: true,
          });
        } else if (session.signedUrl) {
          setVoice(false);
          sessionsStarted.current += 1;
          resumeHere.current = drive;
          startSession({
            signedUrl: session.signedUrl,
            textOnly: true,
            dynamicVariables,
            stripAudioTags: true,
          });
        } else {
          setFailure('The Keeper is not set up yet.');
        }
      } catch (error) {
        if (!abort.signal.aborted) setFailure(describeFailure(error, retry));
      }
    })();
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one session per panel, per drive session key
  }, [placesReady, sessionKey]);

  useEffect(
    () => () => {
      window.clearTimeout(recorderTimer.current);
      endSession();
    },
    [endSession],
  );

  // Drive events go to the Keeper as hidden messages; only the latest waits for a connection.
  // A fresh session while parked learns where the car is.
  useEffect(() => {
    if (!drive) return;
    if (driveEvent && driveEvent.seq !== sentSeq.current) {
      sentSeq.current = driveEvent.seq;
      pendingDrive.current = driveEvent.text;
    }
    if (status !== 'connected') return;
    let text = pendingDrive.current;
    pendingDrive.current = null;
    if (resumeHere.current) {
      resumeHere.current = false;
      const here = details.current.find((d) => d.place.id === placeIdRef.current)?.place;
      if (!text && here) text = `Still parked at ${here.name}, mile ${here.mile}.`;
    }
    if (text) sendUserMessage(`${DRIVE_MARKER} ${text}`);
  }, [drive, driveEvent, status, sendUserMessage]);

  useEffect(() => {
    if (status === 'connected' && !voice && !drive) inputRef.current?.focus();
  }, [status, voice, drive]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, awaitingReply]);

  useConversationClientTool('play_ghost', async (params) => {
    const id = typeof params.ghost_id === 'string' ? params.ghost_id : '';
    const answer = (result: PlayGhostResult) => JSON.stringify(result);

    const where = scope === 'road' ? null : placeIdRef.current;
    const here = where ? details.current.find((d) => d.place.id === where) : undefined;
    const ghost = here?.threads.flatMap((t) => t.ghosts).find((g) => g.id === id);
    if (!ghost) {
      const elsewhere = details.current.some((d) =>
        d.threads.some((t) => t.ghosts.some((g) => g.id === id)),
      );
      return answer({ ok: false, reason: elsewhere || !here ? 'not_here' : 'unknown' });
    }
    if (ghost.state !== 'open') return answer({ ok: false, reason: ghost.state });

    const wasMuted = muted.current;
    if (voice) {
      const until = performance.now() + SPEAKING_WAIT_MS;
      while (speaking.current && performance.now() < until) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      setMuted(true);
    }
    setPlaying(true);
    append('note', `Playing the voice from ${dateInWords(ghost.createdAt)}.`);
    try {
      const { played, skipped } = await player.playOne(ghost);
      return answer({ ok: true, played, skipped });
    } finally {
      setPlaying(false);
      if (voice) setMuted(wasMuted);
    }
  });

  useConversationClientTool('open_recorder', (params) => {
    const query = new URLSearchParams();
    const where = placeIdRef.current;
    if (where) query.set('place', where);
    if (typeof params.reply_to_ghost_id === 'string' && params.reply_to_ghost_id) {
      query.set('replyTo', params.reply_to_ghost_id);
    }
    const search = query.toString();
    append('note', 'Opening the recorder.');
    window.clearTimeout(recorderTimer.current);
    recorderTimer.current = window.setTimeout(() => {
      endSession();
      navigate(search ? `/leave?${search}` : '/leave');
    }, RECORDER_DELAY_MS);
  });

  useConversationClientTool('show_place', (params) => {
    if (typeof params.place_id === 'string') onShowPlace?.(params.place_id);
  });

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || status !== 'connected') return;
    pendingSent.current.push(text);
    append('you', text);
    setAwaitingReply(true);
    sendUserMessage(text);
    setDraft('');
  }

  function close() {
    window.clearTimeout(recorderTimer.current);
    endSession();
    onClose?.();
  }

  const placeFailure = places.error && !places.data ? describeFailure(places.error, retry) : null;
  const shownFailure = failure ?? placeFailure;
  let statusText = '';
  if (shownFailure) statusText = shownFailure;
  else if (status === 'error') statusText = lostConnection;
  else if (status === 'connected') {
    if (playing) statusText = 'Playing the voice.';
    else if (voice) {
      statusText = isSpeaking
        ? 'The Keeper is speaking.'
        : isMuted
          ? 'Your microphone is off.'
          : 'The Keeper is listening.';
    } else if (awaitingReply) statusText = 'The Keeper is thinking.';
    else if (drive) statusText = 'Riding along.';
  } else if (connected && !starting) statusText = 'The conversation has ended.';
  else statusText = 'Connecting to the Keeper';

  const live = status === 'connected';
  const canReconnect =
    drive &&
    (shownFailure !== null || status === 'error' || (!starting && status === 'disconnected'));

  const logList = (
    <ol className="kpr-log" ref={logRef} aria-live="polite" aria-label="Conversation">
      {log.map((entry) => (
        <li key={entry.id} className={`kpr-msg kpr-msg--${entry.role}`}>
          {entry.role !== 'note' && (
            <span className="kpr-who">{entry.role === 'keeper' ? 'The Keeper' : 'You'}</span>
          )}
          <p className="kpr-text">{entry.text}</p>
        </li>
      ))}
    </ol>
  );

  if (drive) {
    // The latest Keeper line leads; anything said after it (your question, a note) follows it.
    let latestIndex = -1;
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i]!.role === 'keeper') {
        latestIndex = i;
        break;
      }
    }
    const earlier = latestIndex >= 0 ? log.slice(0, latestIndex) : [];
    const latest = latestIndex >= 0 ? log[latestIndex] : null;
    const after = log.slice(latestIndex + 1);
    const broken = shownFailure !== null || status === 'error';
    let word: string;
    if (broken) word = 'Offline';
    else if (live) word = playing ? 'Playing a voice' : awaitingReply ? 'Thinking' : 'Listening';
    else if (starting) word = connected || attempt > 0 ? 'Reconnecting' : 'Connecting';
    else word = 'Offline';
    const problem = broken || (!live && !starting) ? statusText : null;

    return (
      <section className="kpr-drive" aria-labelledby="kpr-title">
        <header className="kpr-drive-head">
          <h2 id="kpr-title" className="kpr-drive-title">
            The Keeper
          </h2>
          <p className={`kpr-drive-status${live ? ' kpr-drive-status--live' : ''}`} role="status">
            {word}
          </p>
        </header>

        <div className="kpr-drive-now" aria-live="polite">
          {latest ? (
            <p key={latest.id} className="kpr-drive-latest">
              {latest.text}
            </p>
          ) : live ? (
            <p className="kpr-drive-latest kpr-drive-latest--empty">
              The Keeper rides along and speaks up as you reach each place.
            </p>
          ) : null}
          {after.map((entry) => (
            <p key={entry.id} className={`kpr-drive-line kpr-drive-line--${entry.role}`}>
              {entry.role === 'you' ? `You: ${entry.text}` : entry.text}
            </p>
          ))}
        </div>

        {problem && (
          <div className="kpr-drive-problem">
            <p className="kpr-drive-problem-text">{problem}</p>
            {canReconnect && (
              <button
                type="button"
                className="gm-btn gm-btn--secondary gm-btn--small"
                onClick={() => setAttempt((n) => n + 1)}
              >
                Reconnect
              </button>
            )}
          </div>
        )}

        {earlier.length > 0 && (
          <>
            <button
              type="button"
              className="kpr-drive-toggle"
              aria-expanded={showEarlier}
              aria-controls="kpr-earlier"
              onClick={() => setShowEarlier((v) => !v)}
            >
              {showEarlier ? 'Hide earlier' : 'Earlier'}
            </button>
            {showEarlier && (
              <ol id="kpr-earlier" className="kpr-drive-earlier" ref={logRef} aria-label="Earlier">
                {earlier.map((entry) => (
                  <li key={entry.id} className={`kpr-drive-line kpr-drive-line--${entry.role}`}>
                    {entry.role === 'you' ? `You: ${entry.text}` : entry.text}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}

        <form className="kpr-drive-form" onSubmit={send}>
          <label className="gm-visually-hidden" htmlFor="kpr-input">
            Ask the Keeper something
          </label>
          <input
            id="kpr-input"
            ref={inputRef}
            className="kpr-input kpr-drive-input"
            type="text"
            autoComplete="off"
            enterKeyHint="send"
            placeholder="Ask the Keeper something"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button
            type="submit"
            className="gm-btn gm-btn--secondary"
            disabled={!live || draft.trim() === ''}
          >
            Ask
          </button>
        </form>
      </section>
    );
  }

  const place = placeId ? places.data?.find((p) => p.id === placeId) : undefined;

  return (
    <section className="kpr-panel" aria-labelledby="kpr-title">
      <header className="kpr-head">
        <h2 id="kpr-title" className="kpr-title">
          Ask the Keeper
        </h2>
        <p className="kpr-where">
          {scope === 'road' ? (
            'About the whole road'
          ) : place ? (
            <>
              At {place.name}, mile <span className="kpr-mile">{place.mile}</span>
            </>
          ) : null}
        </p>
      </header>

      {logList}

      <p className="kpr-status" role="status">
        {statusText}
      </p>

      {voice ? (
        <div className="kpr-actions">
          <button
            type="button"
            className="gm-btn gm-btn--secondary"
            aria-pressed={isMuted}
            disabled={!live || playing}
            onClick={() => setMuted(!isMuted)}
          >
            {isMuted ? 'Turn on your microphone' : 'Mute your microphone'}
          </button>
          <button type="button" className="gm-btn gm-btn--secondary" onClick={close}>
            End the conversation
          </button>
        </div>
      ) : (
        <form className="kpr-form" onSubmit={send}>
          <label className="kpr-label" htmlFor="kpr-input">
            Your question
          </label>
          <input
            id="kpr-input"
            ref={inputRef}
            className="kpr-input"
            type="text"
            autoComplete="off"
            value={draft}
            disabled={!live}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="kpr-actions">
            <button
              type="submit"
              className="gm-btn gm-btn--secondary"
              disabled={!live || draft.trim() === ''}
            >
              Send
            </button>
            <button type="button" className="gm-btn gm-btn--secondary" onClick={close}>
              Close
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
