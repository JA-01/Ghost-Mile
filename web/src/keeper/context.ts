import type { GhostView, PlaceDetail, PlaceSummary, ThreadView } from '@ghostmile/shared';
import { LIFETIME_LABEL, firstSentence, stripAudioTags } from '@ghostmile/shared';
import { countInWords, dateInWords, monthYear } from '../archive/format.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function voiceLines(g: GhostView): string[] {
  const answers = g.replyToId ? ` Answers ${g.replyToId}.` : '';
  if (g.state === 'sealed') {
    const until = g.sealedUntil ? dateInWords(g.sealedUntil) : 'a later date';
    return [`- [${g.id}]${answers} Sealed until ${until}. You do not know what it says.`];
  }
  if (g.state === 'faded') {
    const on = g.expiresAt ? dateInWords(g.expiresAt) : 'an unknown date';
    return [`- [${g.id}]${answers} Faded on ${on}. It is gone; you only know it existed.`];
  }
  const themes = g.themes.length > 0 ? ` Themes: ${g.themes.join(', ')}.` : '';
  const head =
    `- [${g.id}] ${dateInWords(g.createdAt)}.${answers}` +
    ` Lifetime: ${LIFETIME_LABEL[g.lifetime].toLowerCase()}.` +
    ` Language: ${g.language}. ${Math.round(g.durationSec)} s.${themes}`;
  return [head, `  "${stripAudioTags(g.transcript ?? '')}"`];
}

function conversationHeader(t: ThreadView): string {
  const first = t.ghosts[0];
  const last = t.ghosts[t.ghosts.length - 1];
  const from = first ? monthYear(first.createdAt) : '';
  const to = last ? monthYear(last.createdAt) : '';
  const span = from === to ? from : `${from} to ${to}`;
  return `CONVERSATION (${t.ghosts.length} voices, ${span})`;
}

/** The current place's archive, per docs/CONTRACT.md §8. */
export function buildPlaceArchive(detail: PlaceDetail): string {
  const lines: string[] = [];
  const singles: GhostView[] = [];
  for (const thread of detail.threads) {
    if (thread.ghosts.length >= 2) {
      lines.push(conversationHeader(thread));
      for (const g of thread.ghosts) lines.push(...voiceLines(g));
    } else {
      singles.push(...thread.ghosts);
    }
  }
  if (singles.length > 0) {
    lines.push('SINGLE VOICES');
    for (const g of singles) lines.push(...voiceLines(g));
  }
  return lines.length > 0 ? lines.join('\n') : 'No voices are here.';
}

/** Every place's open voices as one-line excerpts, in mile order. */
export function buildRoadArchive(details: PlaceDetail[], excludePlaceId?: string): string {
  const blocks: string[] = [];
  const sorted = details
    .filter((d) => d.place.id !== excludePlaceId)
    .sort((a, b) => a.place.mile - b.place.mile);
  for (const { place, threads } of sorted) {
    if (place.counts.open === 0 && place.counts.sealed === 0) continue;
    const lines = [`## ${place.name}, mile ${place.mile}: ${place.counts.open} open, ${place.counts.sealed} sealed`];
    const open = threads
      .flatMap((t) => t.ghosts)
      .filter((g) => g.state === 'open')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const g of open) {
      const themes = g.themes.length > 0 ? ` Themes: ${g.themes.join(', ')}.` : '';
      const excerpt = firstSentence(stripAudioTags(g.transcript ?? ''));
      lines.push(`- [${g.id}] ${dateInWords(g.createdAt)}.${themes} "${excerpt}"`);
    }
    blocks.push(lines.join('\n'));
  }
  return blocks.length > 0 ? blocks.join('\n') : 'none';
}

function placeOpening(place: PlaceSummary): string {
  const where = place.id.startsWith('mile-')
    ? `This is mile ${Math.floor(place.mile)}.`
    : `This is ${place.name}, mile ${Math.floor(place.mile)}.`;
  const n = place.counts.open + place.counts.sealed;
  const voices =
    n === 0
      ? 'No voices are here yet.'
      : `${capitalize(countInWords(n))} ${n === 1 ? 'voice was' : 'voices were'} left here.`;
  return `${where} ${voices} What would you like to know?`;
}

function roadOpening(details: PlaceDetail[]): string {
  const byMile = details.map((d) => d.place).sort((a, b) => a.mile - b.mile);
  const first = byMile[0];
  const last = byMile[byMile.length - 1];
  const where =
    first && last && first.id !== last.id
      ? `This is the whole road, ${first.name} to ${last.name}.`
      : 'This is the whole road.';
  const n = byMile.reduce((sum, p) => sum + p.counts.open + p.counts.sealed, 0);
  const voices =
    n === 0
      ? 'No voices are on it yet.'
      : `${capitalize(countInWords(n))} ${n === 1 ? 'voice is' : 'voices are'} on it.`;
  return `${where} ${voices} Where should we start?`;
}

/** Every place with visible voices, in mile order, each headed by its name, id and mile. */
function buildDriveArchive(details: PlaceDetail[]): string {
  const blocks = [...details]
    .sort((a, b) => a.place.mile - b.place.mile)
    .filter((d) => d.threads.some((t) => t.ghosts.length > 0))
    .map((d) => `## ${d.place.name} (${d.place.id}), mile ${d.place.mile}\n${buildPlaceArchive(d)}`);
  return blocks.length > 0 ? blocks.join('\n\n') : 'none';
}

/** The eight dynamic variables sent at Keeper session start. */
export function buildDynamicVariables(args: {
  scope: 'place' | 'road' | 'drive';
  place?: PlaceSummary;
  detail?: PlaceDetail;
  allDetails: PlaceDetail[];
  justHeard: string[];
  nowIso: string;
  /** Drive scope: the session restarts (the demo date or archive changed), so the opening only restates the date. */
  restart?: boolean;
}): Record<string, string> {
  const { scope, detail, allDetails, justHeard, nowIso } = args;
  const place = detail?.place ?? args.place;
  // "Monday 30 November 2026", read in UTC.
  const today = `${WEEKDAYS[new Date(nowIso).getUTCDay()] ?? ''} ${dateInWords(nowIso)}`;
  const heard = justHeard.length > 0 ? justHeard.join(',') : 'none';

  if (scope === 'drive') {
    return {
      scope: 'drive',
      opening_line: args.restart
        ? `It is ${today} now.`
        : "I'm the Keeper. I'll ride along and tell you when you're near a voice.",
      place_name: 'Route 66',
      place_id: 'none',
      today,
      just_heard: heard,
      place_archive: buildDriveArchive(allDetails),
      road_archive: 'none',
    };
  }

  if (scope === 'place' && place) {
    return {
      scope: 'place',
      opening_line: placeOpening(place),
      place_name: place.name,
      place_id: place.id,
      today,
      just_heard: heard,
      place_archive: detail ? buildPlaceArchive(detail) : 'none',
      road_archive: buildRoadArchive(allDetails, place.id),
    };
  }

  return {
    scope: 'road',
    opening_line: roadOpening(allDetails),
    place_name: 'Route 66',
    place_id: 'none',
    today,
    just_heard: 'none',
    place_archive: 'none',
    road_archive: buildRoadArchive(allDetails),
  };
}
