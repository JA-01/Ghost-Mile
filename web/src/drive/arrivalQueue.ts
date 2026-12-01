import type { GhostView, PlaceDetail, ThreadView } from '@ghostmile/shared';

const MAX_CONVERSATION = 4;
const MAX_SINGLES = 2;

/**
 * What plays on arrival: the largest living conversation (the thread with the most open
 * voices, at least 2, with something unheard) in time order, its last 4 voices at most;
 * then up to 2 unheard open voices from the other threads, newest first.
 */
export function buildArrivalQueue(detail: PlaceDetail, heard: ReadonlySet<string>): GhostView[] {
  let main: ThreadView | undefined;
  let mainVoices: GhostView[] = [];
  for (const thread of detail.threads) {
    const voices = thread.ghosts.filter((g) => g.state === 'open');
    if (voices.length < 2 || voices.length <= mainVoices.length) continue;
    if (!voices.some((g) => !heard.has(g.id))) continue;
    main = thread;
    mainVoices = voices;
  }

  const conversation = mainVoices
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .slice(-MAX_CONVERSATION);

  const singles = detail.threads
    .filter((t) => t !== main)
    .flatMap((t) => t.ghosts.filter((g) => g.state === 'open' && !heard.has(g.id)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_SINGLES);

  return [...conversation, ...singles];
}
