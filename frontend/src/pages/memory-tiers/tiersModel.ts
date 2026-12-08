// Pure helpers of the memory tier pages: which tabs, which tier a URL means, what a card says. No React, no fetch.
import type { Tier, TierCounts, TierDoc, TierFade, TierSearch, TierSort } from '../../api/tiers';

export const SUPERSEDED = 'superseded';
export const ARCHIVE = 'archive';
export const DEFAULT_TIER = 'learning';
/** The fixed colour of the Superseded view (it is not in the tier list). */
export const SUPERSEDED_COLOR = '#FB7185';

export const inLadder = (tiers: Tier[]): Tier[] => [...tiers].sort((a, b) => a.order - b.order);

/** Tabs with a colour dot and a count: every enabled tier that is not locked, in ladder order. */
export function mainTabs(tiers: Tier[]): Tier[] {
  return inLadder(tiers).filter((tier) => tier.enabled && !tier.locked);
}

/** Muted tabs after the divider: the locked tiers whose tab is on (Archive). Superseded is added by the row itself, when its view is on. */
export function quietTabs(tiers: Tier[]): Tier[] {
  return inLadder(tiers).filter((tier) => tier.enabled && tier.locked);
}

/**
 * The tier a `?tier=` means: the view Superseded, or any tier in the list (a tier that is switched off still opens, to say
 * so: Paper S4); anything else falls to learning, or the first tab.
 */
export function resolveTier(param: string | null, tiers: Tier[]): string {
  if (param === SUPERSEDED) return SUPERSEDED;
  if (param && tiers.some((tier) => tier.key === param)) return param;
  const on = mainTabs(tiers);
  return on.find((tier) => tier.key === DEFAULT_TIER)?.key ?? on[0]?.key ?? DEFAULT_TIER;
}

/** A tier reached by URL while its switch is off (Archive is locked: its switch hides the tab only). */
export const isOff = (key: string, tiers: Tier[]): boolean => tiers.some((tier) => tier.key === key && !tier.enabled && !tier.locked);

/** Where Restore puts an archived note: the tier it came from if that tier still exists and is on, else Learning. */
export function restoreTarget(doc: TierDoc, tiers: Tier[]): string {
  const from = doc.previous_tier;
  return from && from !== ARCHIVE && tiers.some((tier) => tier.key === from && tier.enabled) ? from : DEFAULT_TIER;
}

export const tierHref = (key: string): string => `/memory?tier=${encodeURIComponent(key)}`;

export function countOf(key: string, counts: TierCounts | null): number | null {
  if (!counts) return null;
  return key === SUPERSEDED ? counts.superseded : counts.counts[key] ?? 0;
}

/** A shelf people may write on from the Studio: on, not locked, not agents-only. */
export const isWritable = (tier: Tier): boolean => tier.enabled && !tier.locked && !tier.agents_only;

/**
 * Where "New note" opens (/learn?new): the tab you are on if people may write there, else the first tier in the ladder where
 * they may, else null (then the page shows the "Written by agents" note instead of a panel).
 */
export function newNoteTarget(tiers: Tier[], view: string): string | null {
  const here = tiers.find((tier) => tier.key === view);
  if (here && isWritable(here)) return here.key;
  return inLadder(tiers).find(isWritable)?.key ?? null;
}

/** Where a card can move: every tier that is on plus the locked ones (Archive, even with its tab off), ladder order, the current one marked. */
export function moveTargets(tiers: Tier[], here: string): Array<{ tier: Tier; here: boolean }> {
  return inLadder(tiers).filter((tier) => tier.enabled || tier.locked).map((tier) => ({ tier, here: tier.key === here }));
}

export type DocSort = TierSort;
const ALL_SORTS: DocSort[] = ['newest', 'oldest', 'title', 'relevance'];

/** The sorts offered: "relevance" only while a search is typed (it ranks the matches); the server does the sorting. */
export const sortOptions = (searching: boolean): DocSort[] => ALL_SORTS.filter((sort) => searching || sort !== 'relevance');

/** The sort in force: relevance means nothing without a search, so it falls back to newest. */
export const effectiveSort = (sort: DocSort, searching: boolean): DocSort => (sort === 'relevance' && !searching ? 'newest' : sort);

/** Epoch milliseconds from epoch seconds, epoch milliseconds or an ISO string; 0 when there is none. */
const stamp = (value: TierDoc['created_at']): number => {
  if (typeof value === 'number') return value < 1e11 ? value * 1000 : value;
  const ms = value ? Date.parse(value) : NaN;
  return Number.isNaN(ms) ? 0 : ms;
};

/** `2026-12-08` from epoch seconds / milliseconds or an ISO string; empty when there is none. */
export function dayOf(value: TierDoc['created_at']): string {
  const ms = stamp(value);
  if (!ms) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

/** A load-more page lands on the cards already shown: the same file is never listed twice. */
export function mergeDocs(shown: TierDoc[], next: TierDoc[]): TierDoc[] {
  const seen = new Set(shown.map((doc) => doc.source_file));
  return [...shown, ...next.filter((doc) => !seen.has(doc.source_file))];
}

/** After a move the card leaves this tier's list (it is on another shelf now), except in Superseded, which keeps tiers. */
export function afterMove(docs: TierDoc[], sourceFile: string, to: string, view: string): TierDoc[] {
  if (view === SUPERSEDED) return docs.map((doc) => (doc.source_file === sourceFile ? { ...doc, tier: to } : doc));
  return to === view ? docs : docs.filter((doc) => doc.source_file !== sourceFile);
}

export const SEARCH_OPTIONS: TierSearch[] = ['boost', 'normal', 'ask', 'hidden'];
export const FADE_OPTIONS: TierFade[] = ['never', 'slow', 'normal', 'fast', 'none'];
