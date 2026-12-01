const DAY_MS = 86_400_000;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const SMALL_NUMBERS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty',
] as const;

/** ISO 639-3 codes Scribe commonly returns, plus the languages of the road itself. */
const LANGUAGES: Record<string, string> = {
  eng: 'English',
  jpn: 'Japanese',
  spa: 'Spanish',
  fra: 'French',
  deu: 'German',
  ita: 'Italian',
  por: 'Portuguese',
  nld: 'Dutch',
  swe: 'Swedish',
  nor: 'Norwegian',
  dan: 'Danish',
  fin: 'Finnish',
  pol: 'Polish',
  ces: 'Czech',
  ell: 'Greek',
  tur: 'Turkish',
  rus: 'Russian',
  ukr: 'Ukrainian',
  ara: 'Arabic',
  heb: 'Hebrew',
  hin: 'Hindi',
  ben: 'Bengali',
  urd: 'Urdu',
  zho: 'Chinese',
  cmn: 'Mandarin',
  yue: 'Cantonese',
  kor: 'Korean',
  vie: 'Vietnamese',
  tha: 'Thai',
  ind: 'Indonesian',
  msa: 'Malay',
  tgl: 'Tagalog',
  fil: 'Filipino',
  nav: 'Navajo',
};

/** Month name for a 0-based UTC month index ("March"). */
export function monthName(index: number): string {
  return MONTHS[index] ?? '';
}

/** "2 March 2025", read in UTC. */
export function dateInWords(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${monthName(d.getUTCMonth())} ${d.getUTCFullYear()}`;
}

/** "September 2024", read in UTC. */
export function monthYear(iso: string): string {
  const d = new Date(iso);
  return `${monthName(d.getUTCMonth())} ${d.getUTCFullYear()}`;
}

/** "eng" → "English"; an unknown code comes back as given. */
export function languageName(code: string): string {
  return LANGUAGES[code.toLowerCase()] ?? code;
}

function unit(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * Whole calendar span between two instants: "3 days", "6 months", "2 years".
 * Null when less than a day apart (or reversed).
 */
export function durationInWords(fromIso: string, toIso: string): string | null {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS);
  if (days < 1) return null;

  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth()) -
    (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
  if (months < 1) return unit(days, 'day');
  if (months < 12) return unit(months, 'month');
  return unit(Math.floor(months / 12), 'year');
}

/** "3 days later", "6 months later", "1 year later"; under a day: "the same day". */
export function gapInWords(fromIso: string, toIso: string): string {
  const span = durationInWords(fromIso, toIso);
  return span === null ? 'the same day' : `${span} later`;
}

/** 0 to 20 in words ("seventeen"); anything else in digits. */
export function countInWords(n: number): string {
  return (Number.isInteger(n) && n >= 0 && SMALL_NUMBERS[n]) || String(n);
}
