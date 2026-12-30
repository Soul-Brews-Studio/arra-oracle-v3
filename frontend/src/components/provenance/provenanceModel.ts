
const DAY = 86_400_000;

/** "—" for a value the document does not have: the row stays, empty is shown. */
export const orDash = (value: string | number | null | undefined): string => (value === null || value === undefined || value === '' ? '—' : String(value));

/** A said time as ms. A date with no time is midnight of that day HERE, so no time zone shifts it to another day. */
export function saidMs(said: number | string | null): number | null {
  if (typeof said !== 'string') return said;
  const [year, month, day] = said.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

/** How long after it was said the note was ingested: "3 days later", "same day"; null when either time is missing. */
export function lateness(said: number | null, ingested: number | null): { same: boolean; days: number } | null {
  if (said === null || ingested === null) return null;
  const days = Math.floor(Math.abs(ingested - said) / DAY);
  return { same: days === 0, days };
}

/** A source worth an "open" link: an http(s) address, or a discord ref (a message link, or discord:guild/channel/message). */
export function openHref(ref: string | null): string | null {
  if (!ref) return null;
  if (/^https?:\/\//i.test(ref)) return ref;
  const discord = /^discord:(?:\/\/)?(\d+)\/(\d+)\/(\d+)$/i.exec(ref);
  if (discord) return `https://discord.com/channels/${discord[1]}/${discord[2]}/${discord[3]}`;
  return null;
}

/** A field value as one line: lists joined, objects as JSON, nothing as "—". */
export function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.map(valueText).join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

