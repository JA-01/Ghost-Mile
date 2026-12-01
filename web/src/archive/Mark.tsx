import type { CSSProperties, JSX } from 'react';
import type { GhostState, Lifetime } from '@ghostmile/shared';

/** The five shapes of DESIGN.md "Marks". State wins over lifetime. */
export type MarkKind = Lifetime | 'sealed' | 'faded';

export function markKind(lifetime: Lifetime, state: GhostState): MarkKind {
  if (state === 'faded') return 'faded';
  if (state === 'sealed') return 'sealed';
  return lifetime;
}

const INK = 'var(--color-ink)';
const MUTED = 'var(--color-muted)';
const RULE = 'var(--color-rule)';
const ACCENT = 'var(--color-accent)';

export interface MarkShapeProps {
  lifetime: Lifetime;
  state: GhostState;
  cx: number;
  cy: number;
  /** Outer radius of the full-size marks; the day dot is drawn smaller. */
  r: number;
  /** 'accent' paints the mark in the one warm signal (the newest mark). */
  tone?: 'default' | 'accent';
  /** Fill inside rings, so a line passing underneath does not show through. */
  holeFill?: string;
}

/** One mark as SVG shapes, for drawing inside an existing <svg> (the chart, the map legend). */
export function MarkShape({
  lifetime,
  state,
  cx,
  cy,
  r,
  tone = 'default',
  holeFill = 'none',
}: MarkShapeProps): JSX.Element {
  const kind = markKind(lifetime, state);
  const accent = tone === 'accent';
  let style: CSSProperties;
  let radius = r;

  switch (kind) {
    case 'memory':
      style = { fill: accent ? ACCENT : INK };
      break;
    case 'echo':
      radius = r - 1;
      style = { fill: holeFill, stroke: accent ? ACCENT : INK, strokeWidth: 2 };
      break;
    case 'ephemeral':
      radius = r * 0.55;
      style = { fill: accent ? ACCENT : INK };
      break;
    case 'sealed': {
      radius = r - 0.75;
      const dash = Math.max(1.5, radius * 0.5);
      style = {
        fill: holeFill,
        stroke: accent ? ACCENT : MUTED,
        strokeWidth: 1.5,
        strokeDasharray: `${dash} ${dash * 0.8}`,
      };
      break;
    }
    case 'faded':
      style = { fill: accent ? ACCENT : RULE };
      break;
  }

  return <circle cx={cx} cy={cy} r={radius} style={style} />;
}

export interface MarkProps {
  lifetime: Lifetime;
  state: GhostState;
  size?: number;
  /** Accessible name; without it the mark is decorative and hidden from assistive tech. */
  title?: string;
}

/** A standalone mark for legends and the rail. */
export function Mark({ lifetime, state, size = 14, title }: MarkProps): JSX.Element {
  const c = size / 2;
  const a11y = title
    ? { role: 'img' as const, 'aria-label': title }
    : { 'aria-hidden': true as const };
  return (
    <svg
      className="arch-mark"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      focusable="false"
      {...a11y}
    >
      {title ? <title>{title}</title> : null}
      <MarkShape lifetime={lifetime} state={state} cx={c} cy={c} r={size * 0.36} />
    </svg>
  );
}
