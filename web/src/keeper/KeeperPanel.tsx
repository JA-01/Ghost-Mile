import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  /** Drive scope: the latest hidden "[drive] <text>" update for the Keeper to narrate. */
  driveEvent?: { seq: number; text: string; arrivalSeq?: number } | null;
  currentArrival?: number | null;
  arrivalHold?: number | null;
  onArrivalReady?(seq: number): void;
  onShowPlace?(placeId: string): void;
  onClose?(): void; // not used in drive scope (always on, no Close button)
  /** Called whenever the Keeper starts or stops speaking out loud (voice mode). */
  onSpeakingChange?(speaking: boolean): void;
  onVoiceModeChange?(voice: boolean): void;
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
const DRIVE_REPLY_MS = 12_000;
const VOICE_IDLE_MS = 700;
const KEEPER_MUTED_KEY = 'ghostmile.keeper.muted';
/** Drive scope keeps only the latest lines on screen. */
const DRIVE_LOG_LIMIT = 6;
const DRIVE_MARKER = '[drive]';

interface DriveTurn {
  arrivalSeq?: number;
  deadline: number;
  replied: boolean;
  spoke: boolean;
}

function describeFailure(error: unknown, retry: string): string {
  if (error instanceof ApiRequestError) {
    return error.status === 502 ? 'The Keeper is not set up yet.' : error.message;
  }
  return `The Keeper could not be reached. ${retry}`;
}

/** Why a voice session could not start or broke, in plain words. */
function describeSessionError(message: string, retry: string): string {
  if (/permission|notallowed|denied|microphone|getusermedia/i.test(message)) {
    return `The Keeper needs your microphone. Allow microphone access for this site. ${retry}`;
  }
  return `The Keeper could not connect: ${message}. ${retry}`;
}

/** The Keeper: a text (or voice) conversation about one place, the whole road, or the drive. */
export function KeeperPanel(props: KeeperPanelProps) {
  return (
    <ConversationProvider>
      <KeeperConversation {...props} />
    </ConversationProvider>
  );
}

function KeeperConversation({
  scope,
  placeId,
  driveEvent,
  currentArrival,
  arrivalHold,
  onArrivalReady,
  onShowPlace,
  onClose,
  onSpeakingChange,
  onVoiceModeChange,
}: KeeperPanelProps) {
  const drive = scope === 'drive';
  const clock = useDemoClock();
  const { version } = useArchiveVersion();
  const places = usePlaces();
  const player = usePlayer();
  const { heard } = useTraveler();
  const navigate = useNavigate();

  const [voice, setVoice] = useState(import.meta.env.VITE_VOICE === 'true');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [starting, setStarting] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [playing, setPlaying] = useState(false);
  /** The traveler's own mic choice; ghost clips mute the mic on top of it. */
  const [userMuted, setUserMuted] = useState(false);
  const [keeperMuted, setKeeperMuted] = useState(() => sessionStorage.getItem(KEEPER_MUTED_KEY) === '1');
  const [showEarlier, setShowEarlier] = useState(false);
  const [turnRevision, setTurnRevision] = useState(0);

  const nextId = useRef(0);
  const details = useRef<PlaceDetail[]>([]);
  const recorderTimer = useRef<number | undefined>(undefined);
  const logRef = useRef<HTMLOListElement>(null);
  const placeIdRef = useRef(placeId);
  const sessionsStarted = useRef(0);
  const seenDriveSeq = useRef<number | null>(null);
  const pendingDrive = useRef<KeeperPanelProps['driveEvent']>(null);
  const turn = useRef<DriveTurn | null>(null);
  const speaking = useRef(false);
  const quietSince = useRef(performance.now());
  const startupHold = useRef<{ seq: number; deadline: number } | null>(null);
  const sessionLive = useRef(false);
  const toolPlaying = useRef(false);
  const arrivalHoldRef = useRef(arrivalHold);
  const resumeHere = useRef(false);

  const retry = 'Reconnect to try again.';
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

  // During an audio clip, silence the Keeper and keep the mic from hearing it.
  const clipPlaying = player.current !== null && player.mode === 'audio';
  const conversation = useConversation({
    micMuted: voice ? userMuted || playing || clipPlaying : undefined,
    volume: voice ? (keeperMuted || clipPlaying ? 0 : 1) : undefined,
    onConnect: () => {
      sessionLive.current = true;
      if (turn.current) turn.current.deadline = performance.now() + DRIVE_REPLY_MS;
      setConnected(true);
      setStarting(false);
    },
    onModeChange: ({ mode }) => {
      speaking.current = mode === 'speaking';
      if (speaking.current) {
        if (turn.current) turn.current.spoke = true;
        setAwaitingReply(false);
      } else {
        quietSince.current = performance.now();
      }
      onSpeakingChange?.(speaking.current);
      setTurnRevision((n) => n + 1);
    },
    onMessage: ({ role, message }) => {
      const text = message.trim();
      if (!text) return;
      if (role === 'agent') {
        if (turn.current) {
          turn.current.replied = true;
          if (!speaking.current) quietSince.current = performance.now();
          setTurnRevision((n) => n + 1);
        }
        setAwaitingReply(false);
        append('keeper', text);
        return;
      }
      // Drive events are the app talking, not the traveler.
      if (text.startsWith(DRIVE_MARKER)) return;
      append('you', text);
      if (drive && voice && !turn.current) {
        turn.current = { deadline: performance.now() + DRIVE_REPLY_MS, replied: false, spoke: false };
        setTurnRevision((n) => n + 1);
      }
      if (voice) setAwaitingReply(true);
    },
    onStatusChange: ({ status }) => {
      if (status !== 'connected') sessionLive.current = false;
    },
    onError: (message) => {
      sessionLive.current = false;
      setAwaitingReply(false);
      setStarting(false);
      setFailure(describeSessionError(message, retry));
    },
    onDisconnect: (details) => {
      sessionLive.current = false;
      speaking.current = false;
      onSpeakingChange?.(false);
      setAwaitingReply(false);
      if (details.reason === 'error') setFailure((current) => current ?? lostConnection);
    },
  });
  const { status, isSpeaking, isMuted, endSession, startSession, sendUserMessage } = conversation;

  useEffect(() => {
    onVoiceModeChange?.(voice);
  }, [onVoiceModeChange, voice]);
  useLayoutEffect(() => {
    placeIdRef.current = placeId;
    arrivalHoldRef.current = arrivalHold;
  }, [placeId, arrivalHold]);

  // Place and road scope start with the values of the first render that has the places, and again on Reconnect.
  // Drive scope also restarts when the demo date or the archive changes.
  const placeList = places.data;
  const placesReady = placeList !== undefined;
  const sessionKey = drive ? `${clock.now}|${version}|${attempt}` : `${attempt}`;
  useEffect(() => {
    if (!placeList) return;
    const abort = new AbortController();
    const now = clock.now;
    void (async () => {
      sessionLive.current = false;
      endSession();
      setFailure(null);
      setStarting(true);
      setAwaitingReply(false);
      turn.current = null;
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
        sessionsStarted.current += 1;
        resumeHere.current = drive;
        // The SDK's configured first message owns the first turn, even before it starts speaking.
        if (drive) turn.current = { deadline: Infinity, replied: false, spoke: false };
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
          sessionsStarted.current -= 1;
          resumeHere.current = false;
          setStarting(false);
          setFailure('The Keeper is not set up yet.');
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          setStarting(false);
          setFailure(describeFailure(error, retry));
        }
      }
    })();
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one session per panel, per drive session key
  }, [placesReady, sessionKey]);

  useEffect(
    () => () => {
      window.clearTimeout(recorderTimer.current);
      sessionLive.current = false;
      endSession();
    },
    [endSession],
  );

  const placeFailure = places.error && !places.data ? describeFailure(places.error, retry) : null;
  const shownFailure = failure ?? placeFailure;

  // Keep only the latest update; never send a parked arrival after leaving it.
  // The SDK has no request ID on agent replies, so allow only one outstanding turn.
  useEffect(() => {
    if (!drive) return;
    if (driveEvent && driveEvent.seq !== seenDriveSeq.current) {
      seenDriveSeq.current = driveEvent.seq;
      pendingDrive.current = driveEvent;
    }
    const pending = pendingDrive.current;
    if (pending?.arrivalSeq !== undefined && pending.arrivalSeq !== currentArrival) {
      pendingDrive.current = null;
    }
    if (arrivalHold != null && startupHold.current?.seq !== arrivalHold) {
      startupHold.current = { seq: arrivalHold, deadline: performance.now() + DRIVE_REPLY_MS };
    }
    if (arrivalHold == null) startupHold.current = null;

    const now = performance.now();
    const wakeAt = (time: number) => {
      const timer = window.setTimeout(() => setTurnRevision((n) => n + 1), Math.max(0, time - now));
      return () => window.clearTimeout(timer);
    };
    const releaseArrival = (seq: number) => {
      quietSince.current = now;
      onArrivalReady?.(seq);
    };
    if (speaking.current) return;

    if (status !== 'connected' || !sessionLive.current || shownFailure) {
      const hold = startupHold.current;
      if (!hold) return;
      if (status === 'error' || shownFailure || (!starting && status === 'disconnected') || now >= hold.deadline) {
        releaseArrival(hold.seq);
      } else {
        return wakeAt(hold.deadline);
      }
      return;
    }

    const idleAt = voice ? quietSince.current + VOICE_IDLE_MS : now;
    const active = turn.current;
    if (active) {
      const completed = active.replied && (!voice || active.spoke);
      const due = completed ? idleAt : Math.max(active.deadline, idleAt);
      if (now < due) return wakeAt(due);
      if (!completed && !active.replied && voice) {
        // A late reply still owns this turn. Bypass the waiting arrival without
        // sending another message that could mistake that reply for its own.
        if (arrivalHold != null) {
          releaseArrival(arrivalHold);
        }
        return;
      }
      turn.current = null;
      if (arrivalHold != null && active.arrivalSeq === arrivalHold) {
        releaseArrival(arrivalHold);
        return;
      }
    }
    if (player.current || toolPlaying.current) return;
    if (now < idleAt) return wakeAt(idleAt);

    const next = pendingDrive.current;
    // The drive sees a parked arrival a render before it publishes the narration.
    if (arrivalHold != null && next?.arrivalSeq !== arrivalHold) return;
    // A voice arrival whose handoff has expired must not be narrated late.
    if (voice && next?.arrivalSeq !== undefined && arrivalHold == null) {
      pendingDrive.current = null;
      resumeHere.current = false;
      return;
    }
    let text = next?.text;
    pendingDrive.current = null;
    if (resumeHere.current) {
      resumeHere.current = false;
      const here = details.current.find((d) => d.place.id === placeIdRef.current)?.place;
      if (!text && here) text = `Still parked at ${here.name}, mile ${here.mile}.`;
    }
    if (text) {
      turn.current = { arrivalSeq: next?.arrivalSeq, deadline: now + DRIVE_REPLY_MS, replied: false, spoke: false };
      sendUserMessage(`${DRIVE_MARKER} ${text}`);
      return wakeAt(turn.current.deadline);
    }
  }, [drive, driveEvent, currentArrival, arrivalHold, onArrivalReady, status, starting,
    shownFailure, voice, player.current, playing, turnRevision, sendUserMessage]);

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

    if (arrivalHoldRef.current != null) return answer({ ok: false, reason: 'unknown' });
    if (voice && speaking.current) {
      const until = performance.now() + SPEAKING_WAIT_MS;
      while (speaking.current && performance.now() < until) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
      }
    }
    if (speaking.current || !sessionLive.current || arrivalHoldRef.current != null
      || placeIdRef.current !== where || toolPlaying.current) {
      return answer({ ok: false, reason: 'unknown' });
    }
    toolPlaying.current = true;
    setPlaying(true);
    append('note', `Playing the voice from ${dateInWords(ghost.createdAt)}.`);
    try {
      const { played, skipped } = await player.playOne(ghost);
      return answer({ ok: true, played, skipped });
    } finally {
      toolPlaying.current = false;
      setPlaying(false);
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

  function close() {
    window.clearTimeout(recorderTimer.current);
    endSession();
    onClose?.();
  }

  let statusText = '';
  if (shownFailure) statusText = shownFailure;
  else if (status === 'error') statusText = lostConnection;
  else if (status === 'connected') {
    if (playing) statusText = 'Playing the voice.';
    else if (voice) {
      statusText = isSpeaking
        ? 'The Keeper is speaking.'
        : awaitingReply
          ? 'The Keeper is thinking.'
          : isMuted
            ? 'Your microphone is off.'
            : 'The Keeper is listening.';
    } else if (drive) statusText = 'Riding along.';
  } else if (connected && !starting) statusText = 'The conversation has ended.';
  else statusText = 'Connecting to the Keeper';

  const live = status === 'connected';
  const canReconnect =
    shownFailure !== null || status === 'error' || (!starting && status === 'disconnected');

  const voiceButtonClass = `gm-btn gm-btn--secondary${drive ? ' gm-btn--small' : ''}`;
  const micButton = voice ? (
    <button
      type="button"
      className={voiceButtonClass}
      aria-pressed={userMuted}
      disabled={!live}
      onClick={() => setUserMuted((m) => !m)}
    >
      {userMuted ? 'Unmute mic' : 'Mute mic'}
    </button>
  ) : null;
  const speakerButton = voice ? (
    <button
      type="button"
      className={voiceButtonClass}
      onClick={() => {
        const muted = !keeperMuted;
        sessionStorage.setItem(KEEPER_MUTED_KEY, muted ? '1' : '0');
        setKeeperMuted(muted);
      }}
    >
      {keeperMuted ? 'Unmute Keeper' : 'Mute Keeper'}
    </button>
  ) : null;
  const reconnectButton = canReconnect ? (
    <button
      type="button"
      className={`gm-btn gm-btn--secondary${drive ? ' gm-btn--small' : ''}`}
      onClick={() => setAttempt((n) => n + 1)}
    >
      Reconnect
    </button>
  ) : null;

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
    else if (live) {
      if (playing || (voice && clipPlaying)) word = 'Playing a voice';
      else if (voice && isSpeaking) word = 'Speaking';
      else if (awaitingReply) word = 'Thinking';
      else if (voice && isMuted) word = 'Mic off';
      else word = voice ? 'Listening' : 'Riding along';
    } else if (starting) word = connected || attempt > 0 ? 'Reconnecting' : 'Connecting';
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
        {voice && (
          <div className="kpr-actions">
            {speakerButton}
            {micButton}
          </div>
        )}

        <div className="kpr-drive-now" aria-live="polite">
          {latest ? (
            <p key={latest.id} className="kpr-drive-latest">
              {latest.text}
            </p>
          ) : live ? (
            <p className="kpr-drive-latest kpr-drive-latest--empty">
              {voice ? 'Ask the Keeper a question out loud.' : 'The Keeper points out voices along the road.'}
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
            {reconnectButton}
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
              <ol id="kpr-earlier" className="kpr-drive-earlier" aria-label="Earlier">
                {earlier.map((entry) => (
                  <li key={entry.id} className={`kpr-drive-line kpr-drive-line--${entry.role}`}>
                    {entry.role === 'you' ? `You: ${entry.text}` : entry.text}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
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

      <div className="kpr-actions">
        {speakerButton}
        {micButton}
        {reconnectButton}
        <button type="button" className="gm-btn gm-btn--secondary" onClick={close}>
          {voice ? 'End the conversation' : 'Close'}
        </button>
      </div>
    </section>
  );
}
