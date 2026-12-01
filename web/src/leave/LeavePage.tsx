import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { LIFETIME_LABEL, THEMES, firstSentence } from '@ghostmile/shared';
import type { GhostView, Lifetime, NewGhostFields, Theme } from '@ghostmile/shared';
import { AppHeader } from '../ui/AppHeader.tsx';
import { api, ApiRequestError } from '../lib/api.ts';
import { useDemoClock } from '../lib/demo-clock.tsx';
import { useArchiveVersion, usePlaceDetail } from '../lib/data.ts';
import { useDrive } from '../drive/drive-state.tsx';
import { dateInWords } from '../archive/format.ts';
import './LeavePage.css';

const VOICE = import.meta.env.VITE_VOICE === 'true';
const MIN_CHARS = 3;
const MAX_CHARS = 600;
const MAX_RECORD_SEC = 60;
const LIFETIMES: Lifetime[] = ['ephemeral', 'echo', 'memory'];
const DAY_MS = 86_400_000;

type ErrorSlot = 'content' | 'reply' | 'place' | 'form';

function slotFor(err: ApiRequestError): ErrorSlot {
  switch (err.code) {
    case 'too_short':
    case 'too_long':
    case 'empty':
      return 'content';
    case 'not_open':
      return 'reply';
    case 'off_road':
    case 'not_found':
      return 'place';
    default:
      return 'form';
  }
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  for (const t of ['audio/webm;codecs=opus', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function LeavePage() {
  const [params] = useSearchParams();
  const placeId = params.get('place');
  const replyToId = params.get('replyTo');
  const navigate = useNavigate();
  const clock = useDemoClock();
  const { bump } = useArchiveVersion();
  const drive = useDrive();
  const detail = usePlaceDetail(placeId);

  const answered = useMemo<GhostView | undefined>(() => {
    if (!replyToId || !detail.data) return undefined;
    for (const t of detail.data.threads) {
      const g = t.ghosts.find((x) => x.id === replyToId);
      if (g) return g;
    }
    return undefined;
  }, [detail.data, replyToId]);

  const placeLabel = placeId
    ? (detail.data?.place.name ?? 'this place')
    : `mile ${Math.round(drive.mile)}`;
  const heading = `${replyToId ? 'Answer' : 'Leave'} a voice at ${placeLabel}`;

  const [text, setText] = useState('');
  const [lifetime, setLifetime] = useState<Lifetime>('echo');
  const [sealOn, setSealOn] = useState(false);
  const tomorrow = isoDate(Date.parse(clock.now) + DAY_MS);
  const [sealDate, setSealDate] = useState(tomorrow);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ slot: ErrorSlot; message: string; retry: boolean } | null>(null);
  const [result, setResult] = useState<GhostView | null>(null);

  const rec = useRecorder();

  const trimmed = text.trim();
  const textValid = trimmed.length >= MIN_CHARS && trimmed.length <= MAX_CHARS;
  const sealValid = !sealOn || sealDate >= tomorrow;
  const canSend = (VOICE ? rec.blob !== null : textValid) && sealValid && !sending && rec.state !== 'recording';

  function toggleTheme(t: Theme) {
    setThemes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length < 2 ? [...cur, t] : cur));
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!canSend) return;
    const fields: NewGhostFields = { lifetime };
    if (replyToId) fields.replyToId = replyToId;
    if (placeId) fields.placeId = placeId;
    else {
      fields.lng = drive.position[0];
      fields.lat = drive.position[1];
    }
    if (sealOn) fields.sealedUntil = `${sealDate}T08:00:00.000Z`;
    if (themes.length > 0) fields.themes = themes.join(',');
    if (!VOICE) fields.text = trimmed;
    setSending(true);
    setError(null);
    try {
      const ghost = await api.createGhost(fields, VOICE ? (rec.blob ?? undefined) : undefined, clock.now);
      bump();
      setResult(ghost);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const slot = slotFor(err);
        const message = err.code === 'not_open' ? "That voice can't be answered any more." : err.message;
        setError({ slot, message, retry: err.code === 'upstream' || slot === 'form' });
      } else {
        setError({ slot: 'form', message: 'Something went wrong. Try again.', retry: true });
      }
    } finally {
      setSending(false);
    }
  }

  function cancel() {
    if (window.history.length > 1) void navigate(-1);
    else void navigate('/');
  }

  const errorFor = (slot: ErrorSlot) =>
    error?.slot === slot ? (
      <p className="lv-error" role="alert">
        {error.message}
      </p>
    ) : null;

  if (result) {
    const transcript = result.transcript ?? (VOICE ? '' : trimmed);
    let fate: string;
    if (result.sealedUntil) fate = `Sealed until ${dateInWords(result.sealedUntil)}. Its lifetime starts when it opens.`;
    else if (result.expiresAt) fate = `This voice fades on ${dateInWords(result.expiresAt)}.`;
    else fate = 'This voice stays on the road.';
    return (
      <>
        <AppHeader />
        <main className="lv-page">
          <section className="lv-done" aria-live="polite">
            <h1 className="lv-title">This is what the road heard</h1>
            {transcript && <blockquote className="lv-quote">{transcript}</blockquote>}
            <p className="lv-meta">{fate}</p>
            <button type="button" className="gm-btn gm-btn--primary" onClick={() => void navigate('/')}>
              Back to the road
            </button>
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <AppHeader />
      <main className="lv-page">
        <h1 className="lv-title">{heading}</h1>
        {detail.error && placeId && <p className="lv-error">{detail.error.message}</p>}
        {errorFor('place')}

        {replyToId && answered && (
          <div className="lv-answered">
            <p className="lv-meta">You are answering a voice left on {dateInWords(answered.createdAt)}.</p>
            {answered.state === 'open' && answered.transcript && (
              <blockquote className="lv-quote">{firstSentence(answered.transcript)}</blockquote>
            )}
          </div>
        )}
        {errorFor('reply')}

        <form className="lv-form" onSubmit={(e) => void send(e)} noValidate>
          {VOICE ? (
            <fieldset className="lv-field">
              <legend className="lv-label">Your voice</legend>
              <div className="lv-recorder">
                {rec.state === 'recording' ? (
                  <button type="button" className="gm-btn gm-btn--record lv-recording" onClick={rec.stop} aria-label="Stop recording">
                    <span className="lv-stop" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gm-btn gm-btn--record"
                    onClick={() => void rec.start()}
                    aria-label={rec.blob ? 'Record again' : 'Start recording'}
                  >
                    <span className="lv-dot" aria-hidden="true" />
                  </button>
                )}
                <p className="lv-hint" aria-live="polite">
                  {rec.state === 'recording'
                    ? `Recording. ${rec.left} s left.`
                    : rec.blob
                      ? 'Listen back, or record again.'
                      : `Up to ${MAX_RECORD_SEC} seconds.`}
                </p>
              </div>
              {rec.url && rec.state !== 'recording' && <audio className="lv-audio" controls src={rec.url} />}
              {rec.problem && (
                <p className="lv-error" role="alert">
                  {rec.problem}
                </p>
              )}
              {errorFor('content')}
            </fieldset>
          ) : (
            <div className="lv-field">
              <label className="lv-label" htmlFor="lv-text">
                {replyToId ? 'Your answer' : 'What would you like to leave here?'}
              </label>
              <textarea
                id="lv-text"
                className="lv-text"
                rows={6}
                maxLength={MAX_CHARS}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-describedby="lv-count"
              />
              <p id="lv-count" className="lv-hint lv-count">
                {trimmed.length < MIN_CHARS
                  ? `Write at least ${MIN_CHARS} characters.`
                  : `Characters left: ${MAX_CHARS - text.length}`}
              </p>
              {errorFor('content')}
            </div>
          )}

          <fieldset className="lv-field">
            <legend className="lv-label">How long it stays</legend>
            <div className="lv-options">
              {LIFETIMES.map((l) => (
                <label key={l} className="lv-chip">
                  <input type="radio" name="lifetime" value={l} checked={lifetime === l} onChange={() => setLifetime(l)} />
                  <span>{LIFETIME_LABEL[l]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="lv-field">
            <legend className="lv-label">When it opens</legend>
            <div className="lv-seal">
              <label className="lv-check">
                <input type="checkbox" checked={sealOn} onChange={(e) => setSealOn(e.target.checked)} />
                <span>Seal for later</span>
              </label>
              {sealOn && (
                <input
                  type="date"
                  className="lv-date"
                  aria-label="Opening date"
                  min={tomorrow}
                  value={sealDate}
                  onChange={(e) => setSealDate(e.target.value)}
                />
              )}
            </div>
            {sealOn && (
              <p className="lv-hint">
                {sealValid ? 'Its lifetime starts when it opens.' : 'Choose a day after today.'}
              </p>
            )}
          </fieldset>

          <fieldset className="lv-field">
            <legend className="lv-label">Themes (choose up to two)</legend>
            <div className="lv-options">
              {THEMES.map((t) => {
                const on = themes.includes(t);
                const full = !on && themes.length >= 2;
                return (
                  <label key={t} className="lv-chip" title={full ? 'You can choose two at most' : undefined}>
                    <input type="checkbox" checked={on} disabled={full} onChange={() => toggleTheme(t)} />
                    <span>{t}</span>
                  </label>
                );
              })}
            </div>
            {themes.length >= 2 && <p className="lv-hint">Remove a theme to choose another.</p>}
          </fieldset>

          {error?.slot === 'form' && (
            <div className="lv-error" role="alert">
              <p>{error.message}</p>
            </div>
          )}

          <div className="lv-actions">
            <button type="button" className="gm-btn gm-btn--secondary" onClick={cancel}>
              Cancel
            </button>
            <button type="submit" className="gm-btn gm-btn--primary" disabled={!canSend} aria-busy={sending}>
              {sending ? 'Sending' : error?.retry ? 'Try again' : replyToId ? 'Leave your answer' : 'Leave your voice'}
            </button>
          </div>
        </form>
      </main>
    </>
  );
}

type RecState = 'idle' | 'recording' | 'done';

function useRecorder() {
  const [state, setState] = useState<RecState>('idle');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [left, setLeft] = useState(MAX_RECORD_SEC);
  const [problem, setProblem] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    const r = recorderRef.current;
    if (r && r.state !== 'inactive') r.stop();
  }, []);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  function stop() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const r = recorderRef.current;
    if (r && r.state !== 'inactive') r.stop();
  }

  async function start() {
    setProblem(null);
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) {
      setProblem('This browser cannot record. Try another browser.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setProblem(
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'The microphone is blocked. Allow it in your browser settings, then try again.'
          : 'No microphone could be opened.',
      );
      return;
    }
    const mimeType = pickMime();
    const r = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const b = new Blob(chunks, { type: r.mimeType || mimeType || 'audio/webm' });
      setBlob(b);
      setUrl(URL.createObjectURL(b));
      setState('done');
    };
    recorderRef.current = r;
    setBlob(null);
    setUrl(null);
    setLeft(MAX_RECORD_SEC);
    r.start();
    setState('recording');
    const startedAt = performance.now();
    timerRef.current = window.setInterval(() => {
      const remaining = MAX_RECORD_SEC - Math.floor((performance.now() - startedAt) / 1000);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) stop();
    }, 250);
  }

  return { state, blob, url, left, problem, start, stop };
}
