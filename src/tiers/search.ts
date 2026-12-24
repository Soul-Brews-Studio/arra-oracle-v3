import type { Database } from 'bun:sqlite';
import { chainToCurrent, lineageOf, type ChainLink } from './chain.ts';
import { BOOST_FACTOR, type Tier } from './types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export const SEARCH_SORTS = ['relevance', 'tier', 'newest'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/**
 * What a search reads. Default: every enabled tier except `hidden` and `ask` ones (archive is always hidden; dream is
 * ask). Naming tiers (`tier=dream`, `tier=bible,experience`) reads exactly those, and so reaches `ask` tiers, and
 * `archive` even when its tab is off; any other tier that is switched off is never read. `tier=all` reads every enabled
 * tier. `superseded` is a view, not a tier: by default a superseded hit is folded into its newest live successor as a
 * trace (`chain`); `tier=superseded` returns the superseded notes themselves, each with its chain.
 */
export interface TierSearchPlan {
  /** Tier keys a live result may belong to; null = no restriction beyond `excluded`. */
  allowed: Set<string> | null;
  /** Keys whose rows must go (default mode): lets rows of an unlisted tier through. */
  excluded: Set<string>;
  explicit: boolean;
  boost: Set<string>;
  /** `tier=superseded` was named: keep superseded notes as they are, with chains. */
  supersededAsked: boolean;
  /** Only superseded notes were asked for (no tier keys next to `superseded`). */
  supersededOnly: boolean;
  sort: SearchSort;
  /** Fold superseded hits into their successors. Off for an asOf read: that asks what was true THEN, and the superseded note was. */
  fold: boolean;
  /** key -> position in the ladder, for sort=tier. */
  rank: Map<string, number>;
}

/** Tier keys named in a `tier` argument: a comma list, an array, or nothing. */
export function parseTierParam(raw: unknown): string[] | null {
  const text = Array.isArray(raw) ? raw.join(',') : typeof raw === 'string' ? raw : '';
  const keys = text.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
  return keys.length ? keys : null;
}

export function parseSearchSort(raw: unknown): SearchSort | null {
  if (raw === undefined || raw === null || raw === '') return 'relevance';
  return SEARCH_SORTS.includes(raw as SearchSort) ? (raw as SearchSort) : null;
}

export function planTierSearch(tiers: readonly Tier[], requested?: unknown, sort: SearchSort = 'relevance', fold = true): TierSearchPlan {
  const asked = parseTierParam(requested);
  const enabled = tiers.filter((t) => t.enabled);
  const boost = new Set(enabled.filter((t) => t.search === 'boost').map((t) => t.key));
  const rank = new Map([...tiers].sort((a, b) => a.order - b.order).map((t, i) => [t.key, i]));
  const base = { boost, sort, rank, fold };
  if (asked) {
    const all = asked.includes('all');
    const supersededAsked = asked.includes('superseded');
    // a locked tier (archive) can be asked for by name even when its tab is off; every other off tier stays unread
    const allowed = new Set(tiers.filter((t) => (t.enabled || t.locked) && (all || asked.includes(t.key))).map((t) => t.key));
    return { ...base, allowed, excluded: new Set(), explicit: true, supersededAsked, supersededOnly: supersededAsked && allowed.size === 0 };
  }
  const excluded = new Set(tiers.filter((t) => !t.enabled || t.search === 'hidden' || t.search === 'ask' || t.locked).map((t) => t.key));
  return { ...base, allowed: null, excluded, explicit: false, supersededAsked: false, supersededOnly: false };
}

type Hit = { id?: string; score?: number };
type Meta = { tier: string; created_at: number; superseded_by: string | null };
const CHUNK = 400;

function metaOf(sqlite: Database, ids: string[]): Map<string, Meta> {
  const out = new Map<string, Meta>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const rows = sqlite.query(`SELECT id, tier, created_at, superseded_by FROM oracle_documents WHERE id IN (${part.map(() => '?').join(',')})`).all(...part) as Array<Meta & { id: string }>;
    for (const r of rows) out.set(r.id, r);
  }
  return out;
}

/** A search result for a note that was not in the pool: it stands in for a superseded hit. */
function resultFor(sqlite: Database, id: string, score: number): (Hit & Record<string, unknown>) | null {
  const d = sqlite.query(`SELECT id, type, source_file, concepts, created_at FROM oracle_documents WHERE id = ?${openRows(sqlite, 'oracle_documents')}`).get(id) as { id: string; type: string; source_file: string; concepts: string; created_at: number } | null;
  if (!d) return null;
  let text: { content: string } | null = null;
  try { text = sqlite.query('SELECT COALESCE((SELECT o.content FROM oracle_document_content o WHERE o.id = c0), c1) AS content FROM oracle_fts_content WHERE c0 = ? LIMIT 1').get(id) as { content: string } | null; } catch { /* no FTS tables: the stand-in has no text */ }
  let concepts: string[] = [];
  try { concepts = JSON.parse(d.concepts) as string[]; } catch { /* keep [] */ }
  return { id: d.id, type: d.type, content: text?.content ?? '', source_file: d.source_file, concepts, score, source: 'fts' };
}

type Traced = Hit & { chain?: ChainLink[]; live?: boolean };

/**
 * A hit on a superseded note is not dropped and not shown as the answer: it is folded into the newest note of its
 * lineage, which then carries `chain` (oldest -> newest). A lineage with no live end returns its newest note with
 * `live: false`. A successor that matched too absorbs the hit (one result, the better score).
 */
function foldSuperseded<T extends Traced>(sqlite: Database, results: T[], meta: Map<string, Meta>): T[] {
  const slot = new Map<string, number>();
  const out: T[] = [];
  const put = (r: T, id: string) => { slot.set(id, out.length); out.push(r); };
  const idsHere = new Set(results.map((r) => r.id).filter((x): x is string => !!x));
  for (const r of results) {
    const id = r.id;
    if (!id) { out.push(r); continue; }
    if (!meta.get(id)?.superseded_by) {
      if (slot.has(id)) { const kept = out[slot.get(id)!]; kept.score = Math.max(kept.score ?? 0, r.score ?? 0); Object.assign(kept, { ...r, chain: kept.chain, ...(kept.live === false ? { live: false } : {}), score: kept.score }); }
      else put(r, id);
      continue;
    }
    const lineage = lineageOf(sqlite, id);
    const target = lineage.newestId;
    const targetHit = target === id ? r : idsHere.has(target) ? results.find((x) => x.id === target)! : (resultFor(sqlite, target, r.score ?? 0) as T | null);
    if (!targetHit) { put({ ...r, chain: lineage.chain, live: false }, id); continue; }
    const merged = { ...targetHit, score: Math.max(targetHit.score ?? 0, r.score ?? 0), chain: lineage.chain, ...(lineage.live ? {} : { live: false }) } as T;
    const at = slot.get(target);
    if (at !== undefined) out[at] = { ...merged, chain: unionChains(out[at].chain, lineage.chain) };
    else put(merged, target);
  }
  return out;
}

const unionChains = (a: ChainLink[] = [], b: ChainLink[] = []) => {
  const seen = new Map(a.map((l) => [l.id, l]));
  for (const l of b) seen.set(l.id, l);
  return [...seen.values()].sort((x, y) => (x.superseded_at ?? '').localeCompare(y.superseded_at ?? '') || x.id.localeCompare(y.id));
};

/**
 * The tier layer of a search, in order: fold superseded hits into their lineage (or, for `tier=superseded`, keep
 * them with their chain), drop what the plan excludes, multiply boosted tiers by 1.25, sort. Rows with no tier
 * (another tenant's, plugin documents) pass in default mode and are dropped when tiers were named.
 */
export function applyTierSearch<T extends Hit>(sqlite: Database, results: T[], plan: TierSearchPlan): T[] {
  if (results.length === 0) return results;
  let meta = metaOf(sqlite, results.map((r) => r.id).filter((x): x is string => !!x));
  let pool = results as Array<T & Traced>;

  if (plan.supersededAsked) {
    pool = pool.filter((r) => (r.id && meta.get(r.id)?.superseded_by) || (!plan.supersededOnly && r.id && !meta.get(r.id)?.superseded_by));
    pool = pool.map((r) => (r.id && meta.get(r.id)?.superseded_by ? { ...r, chain: chainToCurrent(sqlite, r.id) } : r));
  } else if (plan.fold) {
    pool = foldSuperseded(sqlite, pool, meta);
    const added = pool.map((r) => r.id).filter((x): x is string => !!x && !meta.has(x));
    if (added.length) meta = new Map([...meta, ...metaOf(sqlite, added)]);
  }

  const kept = pool.filter((r) => {
    const m = r.id ? meta.get(r.id) : undefined;
    if (plan.supersededAsked && m?.superseded_by) return true;
    if (plan.explicit) return !!m && !!plan.allowed?.has(m.tier);
    return !m || !plan.excluded.has(m.tier);
  });
  let boosted = false;
  const scored = kept.map((r) => {
    const m = r.id ? meta.get(r.id) : undefined;
    if (!m || !plan.boost.has(m.tier) || typeof r.score !== 'number' || m.superseded_by) return r;
    boosted = true;
    return { ...r, score: r.score * BOOST_FACTOR };
  });

  const tierRank = (r: T) => plan.rank.get(meta.get(r.id ?? '')?.tier ?? '') ?? plan.rank.size;
  const keyed = scored.map((r, i) => ({ r, i }));
  if (plan.sort === 'tier') keyed.sort((a, b) => tierRank(a.r) - tierRank(b.r) || (b.r.score ?? 0) - (a.r.score ?? 0) || a.i - b.i);
  else if (plan.sort === 'newest') keyed.sort((a, b) => (meta.get(b.r.id ?? '')?.created_at ?? 0) - (meta.get(a.r.id ?? '')?.created_at ?? 0) || a.i - b.i);
  else if (boosted) keyed.sort((a, b) => (b.r.score ?? 0) - (a.r.score ?? 0) || a.i - b.i);
  return keyed.map(({ r }) => r);
}
