import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  ConversationProvider,
  useConversation,
  useConversationClientTool,
} from '@elevenlabs/react';
import type { GhostState, PlaceDetail } from '@ghostmile/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { usePlaces } from '../lib/data.ts';
import { useDemoClock } from '../lib/demo-clock.tsx';
import { usePlayer, type PlayResult } from '../lib/player.tsx';
import { useTraveler } from '../lib/traveler.tsx';
import { dateInWords } from '../archive/format.ts';
import { buildDynamicVariables } from './context.ts';
import './KeeperPanel.css';

export interface KeeperPanelProps {
  scope: 'place' | 'road';
  placeId?: string;
  onShowPlace?(placeId: string): void;
  onClose?(): void;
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
const LOST_CONNECTION = 'The Keeper lost the connection. Close and ask again.';

function describeFailure(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.status === 502 ? 'The Keeper is not set up yet.' : error.message;
  }
  return 'The Keeper could not be reached. Close and ask again.';
}

/** The Keeper: a text (or voice) conversation about one place or the whole road. */
export function KeeperPanel(props: KeeperPanelProps) {
  return (
    <ConversationProvider>
      <KeeperConversation {...props} />
    </ConversationProvider>
  );
}

function KeeperConversation({ scope, placeId, onShowPlace, onClose }: KeeperPanelProps) {
  const clock = useDemoClock();
  const places = usePlaces();
  const player = usePlayer();
  const { heard } = useTraveler();
  const navigate = useNavigate();

  const [voice, setVoice] = useState(import.meta.env.VITE_VOICE === 'true');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [draft, setDraft] = useState('');

  const nextId = useRef(0);
  const pendingSent = useRef<string[]>([]);
  const details = useRef<PlaceDetail[]>([]);
  const recorderTimer = useRef<number | undefined>(undefined);
  const speaking = useRef(false);
  const muted = useRef(false);
  const logRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const append = useCallback((role: LogEntry['role'], text: string) => {
    setLog((prev) => [...prev, { id: nextId.current++, role, text }]);
  }, []);

  const conversation = useConversation({
    onConnect: () => setConnected(true),
    onMessage: ({ role, message }) => {
      const text = message.trim();
      if (!text) return;
      if (role === 'agent') {
        setAwaitingReply(false);
        append('keeper', text);
        return;
      }
      // Typed messages are logged on send; skip their echo.
      const echo = pendingSent.current.indexOf(text);
      if (echo >= 0) pendingSent.current.splice(echo, 1);
      else append('you', text);
    },
    onDisconnect: (details) => {
      setAwaitingReply(false);
      if (details.reason === 'error') setFailure(LOST_CONNECTION);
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

  // Start once, with the values of the first render that has the places.
  const placeList = places.data;
  const placesReady = placeList !== undefined;
  useEffect(() => {
    if (!placeList) return;
    const abort = new AbortController();
    const now = clock.now;
    void (async () => {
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
        const here = new Set(detail?.threads.flatMap((t) => t.ghosts.map((g) => g.id)));
        const dynamicVariables = buildDynamicVariables({
          scope,
          detail,
          allDetails,
          justHeard: [...heard].filter((id) => here.has(id)),
          nowIso: now,
        });
        if (session.mode === 'voice' && session.conversationToken) {
          setVoice(true);
          startSession({
            conversationToken: session.conversationToken,
            connectionType: 'webrtc',
            dynamicVariables,
            stripAudioTags: true,
          });
        } else if (session.signedUrl) {
          setVoice(false);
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
        if (!abort.signal.aborted) setFailure(describeFailure(error));
      }
    })();
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one session per panel
  }, [placesReady]);

  useEffect(
    () => () => {
      window.clearTimeout(recorderTimer.current);
      endSession();
    },
    [endSession],
  );

  useEffect(() => {
    if (status === 'connected' && !voice) inputRef.current?.focus();
  }, [status, voice]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, awaitingReply]);

  useConversationClientTool('play_ghost', async (params) => {
    const id = typeof params.ghost_id === 'string' ? params.ghost_id : '';
    const answer = (result: PlayGhostResult) => JSON.stringify(result);

    const here =
      scope === 'place' ? details.current.find((d) => d.place.id === placeId) : undefined;
    const ghost = here?.threads.flatMap((t) => t.ghosts).find((g) => g.id === id);
    if (!ghost) {
      const elsewhere = details.current.some((d) =>
        d.threads.some((t) => t.ghosts.some((g) => g.id === id)),
      );
      return answer({ ok: false, reason: elsewhere || scope === 'road' ? 'not_here' : 'unknown' });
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
    if (placeId) query.set('place', placeId);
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

  const placeFailure = places.error && !places.data ? describeFailure(places.error) : null;
  let statusText = '';
  if (failure ?? placeFailure) statusText = failure ?? placeFailure ?? '';
  else if (status === 'error') statusText = LOST_CONNECTION;
  else if (status === 'connected') {
    if (playing) statusText = 'Playing the voice.';
    else if (voice) {
      statusText = isSpeaking
        ? 'The Keeper is speaking.'
        : isMuted
          ? 'Your microphone is off.'
          : 'The Keeper is listening.';
    } else if (awaitingReply) statusText = 'The Keeper is thinking.';
  } else if (connected) statusText = 'The conversation has ended.';
  else statusText = 'Connecting to the Keeper';

  const place = placeId ? places.data?.find((p) => p.id === placeId) : undefined;
  const live = status === 'connected';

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
              className="gm-btn gm-btn--primary"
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
