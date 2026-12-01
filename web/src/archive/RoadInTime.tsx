import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { JSX, KeyboardEvent } from 'react';
import { LIFETIME_LABEL } from '@ghostmile/shared';
import type { ArchiveStats, PlaceSummary, TimelineMark } from '@ghostmile/shared';
import { dateInWords, durationInWords, monthName, monthYear } from './format.ts';
import { Mark, MarkShape } from './Mark.tsx';
import './RoadInTime.css';

export interface RoadInTimeProps {
  stats: ArchiveStats;
  places: PlaceSummary[];
  routeLengthMiles: number;
  /** Ghost drawn in the accent with a label; defaults to the newest mark in the timeline. */
  highlightGhostId?: string | null;
  onSelectPlace?: (placeId: string) => void;
}

const DAY_MS = 86_400_000;
/** Below this container width the chart switches to its narrow layout. */
const COMPACT_BELOW = 640;
/** Rough advance width of the body face at --text-sm, for fitting labels. */
const CHAR_W = 7.6;
const LINE_H = 17;
/** Baseline offset of the first line inside a label block. */
const FIRST_BASELINE = 13;
const MARK_R = 4;
const HIGHLIGHT_R = 5.5;
const MAX_STRAND_GAP = 6;
const MIN_STRAND_GAP = 2;

interface Segment {
  x1: number;
  x2: number;
  sealed: boolean;
}

interface Strand {
  mark: TimelineMark;
  x0: number;
  y: number;
  segments: Segment[];
}

interface PlaceRow {
  id: string;
  name: string;
  mile: number;
  baseY: number;
  /** Centre of the label block after collision relaxation. */
  labelY: number;
  lines: string[];
  mileLine: string | null;
  blockH: number;
  strands: Strand[];
}

interface Tick {
  key: string;
  x: number;
  label: string;
}

interface HighlightLabel {
  lines: string[];
  x: number;
  anchor: 'start' | 'end';
  firstBaseline: number;
}

interface Layout {
  width: number;
  height: number;
  plotL: number;
  plotR: number;
  plotT: number;
  plotB: number;
  axisY: number;
  rows: PlaceRow[];
  strands: Strand[];
  byId: Map<string, Strand>;
  ticks: Tick[];
  highlight: Strand | null;
  highlightLabel: HighlightLabel | null;
  summary: string;
}

function formatMile(mile: number): string {
  return Number.isInteger(mile) ? String(mile) : mile.toFixed(1);
}

function byCreated(a: TimelineMark, b: TimelineMark): number {
  return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.ghostId.localeCompare(b.ghostId);
}

/** Greedy word wrap to at most `maxLines`; the last line is cut with an ellipsis if it must be. */
function wrapWords(text: string, maxChars: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    const next = current ? `${current} ${word}` : word;
    if (!current || next.length <= maxChars) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const head = lines.slice(0, maxLines - 1);
  const rest = lines.slice(maxLines - 1).join(' ');
  head.push(rest.length > maxChars ? `${rest.slice(0, maxChars - 1).trimEnd()}…` : rest);
  return head;
}

function textWidth(lines: string[]): number {
  return Math.max(0, ...lines.map((line) => line.length)) * CHAR_W;
}

/** Spread label blocks so none overlap, keeping each as near its mile as the space allows. */
function relaxLabels(rows: PlaceRow[], minY: number, maxY: number): void {
  const pad = 6;
  let prev: PlaceRow | undefined;
  for (const row of rows) {
    row.labelY = prev
      ? Math.max(row.baseY, prev.labelY + (prev.blockH + row.blockH) / 2 + pad)
      : Math.max(row.baseY, minY + row.blockH / 2);
    prev = row;
  }
  let next: PlaceRow | undefined;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!row) continue;
    row.labelY = next
      ? Math.min(row.labelY, next.labelY - (row.blockH + next.blockH) / 2 - pad)
      : Math.min(row.labelY, maxY - row.blockH / 2);
    next = row;
  }
  const first = rows[0];
  if (first) first.labelY = Math.max(first.labelY, minY + first.blockH / 2);
}

function timeTicks(t0: number, t1: number, xOf: (ms: number) => number, plotL: number, plotR: number): Tick[] {
  const candidates: Tick[] = [];
  const firstYear = new Date(t0).getUTCFullYear();
  const lastYear = new Date(t1).getUTCFullYear();
  for (let year = firstYear + 1; year <= lastYear; year++) {
    const ms = Date.UTC(year, 0, 1);
    if (ms > t0 && ms < t1) candidates.push({ key: `y${year}`, x: xOf(ms), label: String(year) });
  }

  // A road younger than two new years reads better in months.
  if (candidates.length < 2) {
    candidates.length = 0;
    const start = new Date(t0);
    let year = start.getUTCFullYear();
    let month = start.getUTCMonth() + 1;
    for (;;) {
      if (month > 11) {
        month = 0;
        year++;
      }
      const ms = Date.UTC(year, month, 1);
      if (ms >= t1) break;
      const label =
        month === 0 || candidates.length === 0 ? monthYear(new Date(ms).toISOString()) : monthName(month);
      candidates.push({ key: `m${year}-${month}`, x: xOf(ms), label });
      month++;
    }
  }

  // Keep labels clear of each other, the left axis and the "Now" label.
  const nowClearance = 2 * CHAR_W + 14;
  const kept: Tick[] = [];
  let lastRight = -Infinity;
  for (const tick of candidates) {
    const half = (tick.label.length * CHAR_W) / 2;
    if (tick.x - half < plotL + 4) continue;
    if (tick.x + half > plotR - nowClearance) continue;
    if (tick.x - half < lastRight + 12) continue;
    kept.push(tick);
    lastRight = tick.x + half;
  }
  return kept;
}

function buildLayout(
  stats: ArchiveStats,
  places: PlaceSummary[],
  routeLengthMiles: number,
  width: number,
  highlightGhostId: string | null | undefined,
): Layout {
  const compact = width < COMPACT_BELOW;
  const gutter = compact ? 124 : 184;
  const height = compact ? 540 : Math.min(600, Math.max(440, Math.round(width * 0.5)));
  const plotL = gutter;
  const plotR = width - (compact ? 20 : 32);
  const plotT = 28;
  const plotB = height - 46;
  const axisY = plotB + 14;

  const lengthMiles =
    routeLengthMiles > 0 ? routeLengthMiles : Math.max(1, ...places.map((place) => place.mile));
  const yOf = (mile: number): number =>
    plotT + (Math.min(Math.max(mile, 0), lengthMiles) / lengthMiles) * (plotB - plotT);

  const nowMs = Date.parse(stats.now);
  const marks = [...stats.timeline].sort(byCreated);
  const first = marks[0];
  const firstMs = first ? Date.parse(first.createdAt) : nowMs - 365 * DAY_MS;
  const span = Math.max(nowMs - firstMs, 30 * DAY_MS);
  const t0 = nowMs - span * 1.04;
  const t1 = nowMs;
  const xOf = (ms: number): number =>
    plotL + ((Math.min(Math.max(ms, t0), t1) - t0) / (t1 - t0)) * (plotR - plotL);

  // One row per place that has a mark, its ghosts in createdAt order.
  const placeById = new Map(places.map((place) => [place.id, place]));
  const clusters = new Map<string, TimelineMark[]>();
  for (const mark of marks) {
    const cluster = clusters.get(mark.placeId);
    if (cluster) cluster.push(mark);
    else clusters.set(mark.placeId, [mark]);
  }

  const maxChars = Math.max(6, Math.floor((gutter - 26) / CHAR_W));
  const rows: PlaceRow[] = [...clusters].map(([id, cluster]) => {
    const place = placeById.get(id);
    const mile = place?.mile ?? cluster[0]?.mile ?? 0;
    const name = place?.name ?? `Mile ${formatMile(mile)}`;
    const lines = wrapWords(name, maxChars, 2);
    const nameIsMile = name.toLowerCase() === `mile ${formatMile(mile)}`;
    const mileLine = compact || nameIsMile ? null : `mile ${formatMile(mile)}`;
    const baseY = yOf(mile);
    return {
      id,
      name,
      mile,
      baseY,
      labelY: baseY,
      lines,
      mileLine,
      blockH: (lines.length + (mileLine ? 1 : 0)) * LINE_H,
      strands: [],
    };
  });
  rows.sort((a, b) => a.mile - b.mile || a.id.localeCompare(b.id));
  relaxLabels(rows, 4, height - 4);

  // Ghosts sharing a place stack a few px apart; the gap shrinks when rows sit close.
  let minRowSpacing = Infinity;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    if (a && b) minRowSpacing = Math.min(minRowSpacing, b.baseY - a.baseY);
  }
  const largest = Math.max(1, ...[...clusters.values()].map((cluster) => cluster.length));
  const gap =
    largest > 1
      ? Math.min(MAX_STRAND_GAP, Math.max(MIN_STRAND_GAP, (minRowSpacing * 0.6) / (largest - 1)))
      : 0;

  const strands: Strand[] = [];
  const byId = new Map<string, Strand>();
  for (const row of rows) {
    const cluster = clusters.get(row.id) ?? [];
    cluster.forEach((mark, i) => {
      const createdMs = Date.parse(mark.createdAt);
      // Memory never ends; a day or a month ends at expiry, or now if still running.
      const endMs =
        mark.lifetime !== 'memory' && mark.expiresAt ? Math.min(Date.parse(mark.expiresAt), nowMs) : nowMs;
      const sealEndMs = mark.sealedUntil ? Math.min(Date.parse(mark.sealedUntil), endMs) : createdMs;
      const x0 = xOf(createdMs);
      const segments: Segment[] = [];
      if (sealEndMs > createdMs) segments.push({ x1: x0, x2: xOf(sealEndMs), sealed: true });
      if (endMs > sealEndMs) segments.push({ x1: xOf(Math.max(sealEndMs, createdMs)), x2: xOf(endMs), sealed: false });
      const strand: Strand = {
        mark,
        x0,
        y: row.baseY + (i - (cluster.length - 1) / 2) * gap,
        segments,
      };
      row.strands.push(strand);
      strands.push(strand);
      byId.set(mark.ghostId, strand);
    });
  }

  const newest = marks[marks.length - 1];
  const highlight =
    (highlightGhostId ? byId.get(highlightGhostId) : undefined) ??
    (newest ? byId.get(newest.ghostId) : undefined) ??
    null;

  let highlightLabel: HighlightLabel | null = null;
  let highlightText: string | null = null;
  if (highlight) {
    const mark = highlight.mark;
    const row = rows.find((r) => r.id === mark.placeId);
    const name = row?.name ?? `Mile ${formatMile(mark.mile)}`;
    const date = dateInWords(mark.createdAt);
    const prefix = newest && mark.ghostId === newest.ghostId ? 'Newest: ' : '';
    highlightText = `${prefix}${name}, ${date}`;

    const fit = (lines: string[]): { x: number; anchor: 'start' | 'end' } | null => {
      const w = textWidth(lines);
      if (highlight.x0 + 10 + w <= plotR) return { x: highlight.x0 + 10, anchor: 'start' };
      if (highlight.x0 - 10 - w >= plotL) return { x: highlight.x0 - 10, anchor: 'end' };
      return null;
    };
    let lines = [highlightText];
    let placed = fit(lines);
    if (!placed) {
      lines = [`${prefix}${name},`, date];
      placed = fit(lines) ?? {
        x: Math.max(plotL, Math.min(highlight.x0 - textWidth(lines) / 2, plotR - textWidth(lines))),
        anchor: 'start',
      };
    }

    // Sit just above the place's stack of lines, or below it at the top of the road.
    const ys = row ? row.strands.map((s) => s.y) : [highlight.y];
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const blockH = (lines.length - 1) * LINE_H;
    let firstBaseline = top - 10 - blockH;
    if (firstBaseline - FIRST_BASELINE < 2) firstBaseline = bottom + 20;
    highlightLabel = { lines, x: placed.x, anchor: placed.anchor, firstBaseline };
  }

  // Spoken summary, every figure counted from the timeline.
  let summary = 'No voices on the road yet.';
  if (first) {
    const counts = { open: 0, sealed: 0, faded: 0 };
    for (const mark of marks) counts[mark.state]++;
    const over = durationInWords(first.createdAt, stats.now);
    const parts = (['open', 'sealed', 'faded'] as const)
      .filter((state) => counts[state] > 0)
      .map((state) => `${counts[state]} ${state}`);
    summary =
      `${marks.length} ${marks.length === 1 ? 'voice' : 'voices'} on the road` +
      `${over ? ` over ${over}` : ''}: ${parts.join(', ')}.` +
      (highlightText ? ` ${highlightText}.` : '');
  }

  return {
    width,
    height,
    plotL,
    plotR,
    plotT,
    plotB,
    axisY,
    rows,
    strands,
    byId,
    ticks: timeTicks(t0, t1, xOf, plotL, plotR),
    highlight,
    highlightLabel,
    summary,
  };
}

function segmentClass(segment: Segment, strand: Strand, accent: boolean): string {
  let cls = 'arch-rit-seg';
  cls += segment.sealed ? ' arch-rit-seg--sealed' : ' arch-rit-seg--open';
  if (strand.mark.state === 'faded') cls += ' arch-rit-seg--faded';
  if (accent) cls += ' arch-rit-seg--accent';
  return cls;
}

/** The archive's shape: one line per ghost across mile and time. Never shows what a ghost says. */
export function RoadInTime({
  stats,
  places,
  routeLengthMiles,
  highlightGhostId,
  onSelectPlace,
}: RoadInTimeProps): JSX.Element {
  const titleId = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);

  // Draw at the container's own pixel width so labels keep their real size on every screen.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = (w: number): void => setWidth(Math.max(300, Math.round(w)));
    measure(frame.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(
    () => buildLayout(stats, places, routeLengthMiles, width, highlightGhostId),
    [stats, places, routeLengthMiles, width, highlightGhostId],
  );
  const { height, plotL, plotR, plotT, plotB, axisY, rows, strands, byId, ticks, highlight, highlightLabel } =
    layout;

  const selectFromKey = (event: KeyboardEvent<SVGGElement>, placeId: string): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelectPlace?.(placeId);
  };

  const threadPath = (strand: Strand): string | null => {
    const parentId = strand.mark.replyToId;
    const parent = parentId ? byId.get(parentId) : undefined;
    if (!parent) return null;
    const x = strand.x0;
    const from = Math.max(x - 12, parent.x0);
    return `M ${from} ${parent.y} C ${x - 4} ${parent.y} ${x - 4} ${strand.y} ${x} ${strand.y}`;
  };

  const quiet = strands.filter((strand) => strand !== highlight);

  return (
    <figure className="arch-rit" aria-labelledby={titleId}>
      <h2 id={titleId} className="arch-rit-title">
        The road in time
      </h2>
      <div ref={frameRef} className="arch-rit-frame">
        <svg
          className="arch-rit-svg"
          viewBox={`0 0 ${layout.width} ${height}`}
          role="group"
          aria-labelledby={titleId}
        >
          <g role="img" aria-label={layout.summary}>
            <title>{layout.summary}</title>

            {ticks.map((tick) => (
              <line key={`g-${tick.key}`} className="arch-rit-guide" x1={tick.x} x2={tick.x} y1={plotT - 8} y2={axisY} />
            ))}
            <line className="arch-rit-axis" x1={plotL} x2={plotR} y1={axisY} y2={axisY} />
            <line className="arch-rit-now" x1={plotR} x2={plotR} y1={plotT - 8} y2={axisY + 6} />
            {ticks.map((tick) => (
              <g key={tick.key}>
                <line className="arch-rit-axis" x1={tick.x} x2={tick.x} y1={axisY} y2={axisY + 6} />
                <text className="arch-rit-tick-label" x={tick.x} y={axisY + 24} textAnchor="middle">
                  {tick.label}
                </text>
              </g>
            ))}
            <text className="arch-rit-now-label" x={plotR} y={axisY + 24} textAnchor="middle">
              Now
            </text>

            {strands.length === 0 ? (
              <text className="arch-rit-empty" x={(plotL + plotR) / 2} y={(plotT + plotB) / 2} textAnchor="middle">
                No voices on the road yet.
              </text>
            ) : null}

            {quiet.map((strand) => {
              const d = threadPath(strand);
              return d ? <path key={`t-${strand.mark.ghostId}`} className="arch-rit-thread" d={d} /> : null;
            })}
            {quiet.map((strand) =>
              strand.segments.map((segment, i) => (
                <line
                  key={`s-${strand.mark.ghostId}-${i}`}
                  className={segmentClass(segment, strand, false)}
                  x1={segment.x1}
                  x2={segment.x2}
                  y1={strand.y}
                  y2={strand.y}
                />
              )),
            )}
            {quiet.map((strand) => (
              <MarkShape
                key={`m-${strand.mark.ghostId}`}
                lifetime={strand.mark.lifetime}
                state={strand.mark.state}
                cx={strand.x0}
                cy={strand.y}
                r={MARK_R}
                holeFill="var(--color-paper)"
              />
            ))}

            {highlight ? (
              <g className="arch-rit-highlight">
                {(() => {
                  const d = threadPath(highlight);
                  return d ? <path className="arch-rit-thread arch-rit-thread--accent" d={d} /> : null;
                })()}
                {highlight.segments.map((segment, i) => (
                  <line
                    key={`hs-${i}`}
                    className={segmentClass(segment, highlight, true)}
                    x1={segment.x1}
                    x2={segment.x2}
                    y1={highlight.y}
                    y2={highlight.y}
                  />
                ))}
                <circle
                  key={`pulse-${highlight.mark.ghostId}`}
                  className="arch-rit-pulse"
                  cx={highlight.x0}
                  cy={highlight.y}
                  r={HIGHLIGHT_R + 1}
                />
                <MarkShape
                  lifetime={highlight.mark.lifetime}
                  state={highlight.mark.state}
                  cx={highlight.x0}
                  cy={highlight.y}
                  r={HIGHLIGHT_R}
                  tone="accent"
                  holeFill="var(--color-paper)"
                />
                {highlightLabel ? (
                  <text className="arch-rit-highlight-label" textAnchor={highlightLabel.anchor}>
                    {highlightLabel.lines.map((line, i) => (
                      <tspan key={i} x={highlightLabel.x} y={highlightLabel.firstBaseline + i * LINE_H}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                ) : null}
              </g>
            ) : null}
          </g>

          <g className="arch-rit-places">
            {rows.map((row) => {
              const top = row.labelY - row.blockH / 2;
              const textX = plotL - 14;
              const interactive = onSelectPlace !== undefined;
              const label = `${row.name}, mile ${formatMile(row.mile)}`;
              return (
                <g
                  key={row.id}
                  className="arch-rit-place"
                  {...(interactive
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        'aria-label': label,
                        onClick: () => onSelectPlace?.(row.id),
                        onKeyDown: (event: KeyboardEvent<SVGGElement>) => selectFromKey(event, row.id),
                      }
                    : {})}
                >
                  <rect className="arch-rit-hit" x={4} y={top - 4} width={plotL - 12} height={row.blockH + 8} />
                  <rect
                    className="arch-rit-ring"
                    x={2}
                    y={top - 6}
                    width={plotL - 8}
                    height={row.blockH + 12}
                  />
                  <path className="arch-rit-leader" d={`M ${plotL - 10} ${row.labelY} L ${plotL - 3} ${row.baseY}`} />
                  <text className="arch-rit-place-name" textAnchor="end" aria-hidden={interactive || undefined}>
                    {row.lines.map((line, i) => (
                      <tspan key={i} x={textX} y={top + FIRST_BASELINE + i * LINE_H}>
                        {line}
                      </tspan>
                    ))}
                    {row.mileLine ? (
                      <tspan
                        className="arch-rit-place-mile"
                        x={textX}
                        y={top + FIRST_BASELINE + row.lines.length * LINE_H}
                      >
                        {row.mileLine}
                      </tspan>
                    ) : null}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <ul className="arch-rit-legend">
        <li>
          <Mark lifetime="memory" state="open" />
          {LIFETIME_LABEL.memory}
        </li>
        <li>
          <Mark lifetime="echo" state="open" />
          {LIFETIME_LABEL.echo}
        </li>
        <li>
          <Mark lifetime="ephemeral" state="open" />
          {LIFETIME_LABEL.ephemeral}
        </li>
        <li>
          <Mark lifetime="memory" state="sealed" />
          Sealed
        </li>
        <li>
          <Mark lifetime="memory" state="faded" />
          Faded
        </li>
      </ul>

      <figcaption className="arch-rit-note">
        Each line follows one voice, from the day it was left to now, or to the day it ends.
      </figcaption>
    </figure>
  );
}
