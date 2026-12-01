import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { JSX, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Mark } from '../archive/Mark.tsx';
import './Intro.css';

interface Step {
  heading: string;
  display?: boolean;
  body: string[];
  figure: () => JSX.Element;
}

const STEPS: Step[] = [
  {
    heading: 'Ghost Mile',
    display: true,
    body: [
      'People left short voice recordings along 89 miles of Route 66, from Seligman to Kingman.',
      'You only hear each one where it was left.',
    ],
    figure: RouteFigure,
  },
  {
    heading: 'Drive',
    body: [
      'Press Start and the car drives the road on the map. When it reaches a place where voices were left, it stops and they play.',
      'The strip at the bottom shows where you are and what’s next. Tap any place to drive there.',
    ],
    figure: DriveFigure,
  },
  {
    heading: 'The Keeper',
    body: [
      'An archivist rides along. It tells you when you’re near a voice and answers your questions.',
      'Ask the Keeper out loud. Its replies also appear on screen.',
    ],
    figure: KeeperFigure,
  },
  {
    heading: 'Leave your own',
    body: [
      'When you’re stopped at a place, answer a voice or leave a new one.',
      'Choose how long it lasts (a day, a month, or for good), or seal it until a date.',
    ],
    figure: LifetimeFigure,
  },
];

export function Intro(props: { onStart(): void; onClose(): void }): JSX.Element {
  const { onStart, onClose } = props;
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const dialogRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const bodyId = useId();

  const last = index === STEPS.length - 1;
  const step = STEPS[index]!;
  const Figure = step.figure;

  const next = useCallback(() => {
    if (index >= STEPS.length - 1) return;
    setDir('forward');
    setIndex(index + 1);
  }, [index]);

  const back = useCallback(() => {
    if (index <= 0) return;
    setDir('back');
    setIndex(index - 1);
  }, [index]);

  useEffect(() => {
    primaryRef.current?.focus();
  }, [index]);

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        back();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, back, onClose]);

  // Keep Tab inside the dialog while it is open.
  function trapTab(e: ReactKeyboardEvent<HTMLDivElement>): void {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const lastEl = focusable[focusable.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && document.activeElement === lastEl) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="intro">
      <div
        ref={dialogRef}
        className="intro-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={bodyId}
        onKeyDown={trapTab}
      >
        <div className="intro-top">
          <p className="intro-count" aria-live="polite">
            {index + 1} of {STEPS.length}
          </p>
          <button type="button" className="intro-skip" onClick={onClose}>
            Skip
          </button>
        </div>

        <div key={index} className="intro-step" data-dir={dir}>
          <div className="intro-figure" aria-hidden="true">
            <Figure />
          </div>
          <h2
            id={headingId}
            className={step.display ? 'intro-heading intro-heading--display' : 'intro-heading'}
          >
            {step.heading}
          </h2>
          <div id={bodyId} className="intro-body">
            {step.body.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </div>

        <div className="intro-nav">
          <ol className="intro-pips" aria-hidden="true">
            {STEPS.map((s, i) => (
              <li
                key={s.heading}
                className="intro-pip"
                data-state={i === index ? 'current' : i < index ? 'done' : 'todo'}
              />
            ))}
          </ol>
          <div className="intro-actions">
            {index > 0 ? (
              <button type="button" className="gm-btn gm-btn--secondary" onClick={back}>
                Back
              </button>
            ) : null}
            {last ? (
              <button
                ref={primaryRef}
                type="button"
                className="gm-btn gm-btn--primary"
                onClick={onStart}
              >
                Start the drive
              </button>
            ) : (
              <button
                ref={primaryRef}
                type="button"
                className="gm-btn gm-btn--primary"
                onClick={next}
              >
                Next
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* Figures: drawn from the app's own vocabulary (road line, place ticks, car, marks). */

function RouteFigure(): JSX.Element {
  // Voice marks scattered along the road, denser around the towns.
  const marks = [18, 30, 52, 96, 118, 150, 196, 232, 262, 300, 318, 340, 384, 402];
  return (
    <div className="intro-route">
      <svg className="intro-svg" viewBox="0 0 420 40">
        <line x1="10" y1="20" x2="410" y2="20" className="intro-road" />
        <line x1="10" y1="12" x2="10" y2="28" className="intro-end" />
        <line x1="410" y1="12" x2="410" y2="28" className="intro-end" />
        {marks.map((x) => (
          <circle key={x} cx={x} cy="20" r="3" className="intro-voice" />
        ))}
      </svg>
      <div className="intro-route-labels">
        <span>Seligman</span>
        <span className="intro-route-miles">89 miles</span>
        <span>Kingman</span>
      </div>
    </div>
  );
}

function DriveFigure(): JSX.Element {
  const places = [40, 130, 250, 380];
  const car = 200;
  return (
    <div className="intro-drive">
      <svg className="intro-svg" viewBox="0 0 420 48">
        <line x1="10" y1="24" x2="410" y2="24" className="intro-road" />
        <line x1="10" y1="24" x2={car} y2="24" className="intro-road-done" />
        {places.map((x) => (
          <line
            key={x}
            x1={x}
            y1="16"
            x2={x}
            y2="32"
            className={x === 250 ? 'intro-tick intro-tick--next' : 'intro-tick'}
          />
        ))}
        <path
          className="intro-car"
          d={`M ${car + 11} 24 L ${car - 7} 14 L ${car - 2} 24 L ${car - 7} 34 Z`}
        />
      </svg>
      <div className="intro-drive-labels">
        <span className="intro-drive-next">Next stop, 4 miles</span>
      </div>
    </div>
  );
}

function KeeperFigure(): JSX.Element {
  return (
    <div className="intro-keeper">
      <p className="intro-keeper-says">
        <span className="intro-keeper-name">The Keeper</span>
        You’re a mile from a voice.
      </p>
      <p className="intro-keeper-you">What's the story behind the old photos?</p>
      <p className="intro-keeper-you">Did anyone answer her?</p>
    </div>
  );
}

function LifetimeFigure(): JSX.Element {
  return (
    <ul className="intro-marks">
      <li>
        <Mark lifetime="ephemeral" state="open" size={22} />
        <span>A day</span>
      </li>
      <li>
        <Mark lifetime="echo" state="open" size={22} />
        <span>A month</span>
      </li>
      <li>
        <Mark lifetime="memory" state="open" size={22} />
        <span>For good</span>
      </li>
      <li>
        <Mark lifetime="memory" state="sealed" size={22} />
        <span>Sealed</span>
      </li>
    </ul>
  );
}
