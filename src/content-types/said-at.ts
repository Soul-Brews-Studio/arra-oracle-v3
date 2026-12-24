/**
 * `said_at` has two shapes (#3432): epoch milliseconds for a moment, and the text `YYYY-MM-DD` for a date with no time.
 * A date is kept as text in the frontmatter and on the row (the INTEGER column holds it as TEXT), so it is never shown
 * as a time nobody said. A reader that needs a number uses saidAtMs.
 */
export type SaidAt = number | string;

/** A real calendar day written `YYYY-MM-DD` (2026-02-30 is not one). */
export function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value);
}

/** Midnight UTC for a date: what a date was stored as before, so comparing and hashing see no change in old rows. */
export const saidAtMs = (value: SaidAt | null | undefined): number | null => (typeof value === 'string' ? Date.parse(value) : value ?? null);
