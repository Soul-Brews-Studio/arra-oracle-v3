// A supersede chain as search and the tier lists send it (Nat 2026-12-08: "Superseded is searched as a trace").
export interface ChainLink {
  id: string;
  title: string;
  source_file: string;
  /** When this note was replaced by the next one in the chain (the last link, the current note, has none). */
  superseded_at?: number | string | null;
  reason?: string | null;
}

/** `2026-12-08` from epoch seconds / milliseconds or an ISO string; '' when there is none. */
export function chainDay(value: ChainLink['superseded_at']): string {
  if (value === null || value === undefined || value === '') return '';
  const ms = typeof value === 'number' ? (value < 1e11 ? value * 1000 : value) : Date.parse(value);
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString().slice(0, 10);
}

/** What sits on the arrow after a link: `2026-12-08 · merged into one note`. */
export function via(link: ChainLink): string {
  return [chainDay(link.superseded_at), link.reason?.trim()].filter(Boolean).join(' · ');
}

/** How many times the newest note replaced an older one: the links before the last. */
export const replacedCount = (chain: ChainLink[] | undefined): number => Math.max(0, (chain?.length ?? 0) - 1);
