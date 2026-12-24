import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { applyTierSearch, parseSearchSort, parseTierParam, planTierSearch } from '@/tiers/search.ts';

const tiers = defaultTiers();

/** documents: [id, tier, created_at, superseded_by?, superseded_at?] */
function db(rows: Array<[string, string, number?, string?, number?]>) {
  const sqlite = new Database(':memory:');
  sqlite.run('CREATE TABLE oracle_fts_content (id INTEGER PRIMARY KEY, c0 TEXT, c1 TEXT, c2 TEXT)');
  sqlite.run('CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY, content TEXT)');
  sqlite.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tier TEXT, created_at INTEGER, type TEXT DEFAULT \'learning\', source_file TEXT, concepts TEXT DEFAULT \'[]\', tenant_id TEXT DEFAULT \'default\', superseded_by TEXT, superseded_at INTEGER, superseded_reason TEXT)');
  for (const [id, tier, created, by, at] of rows) sqlite.run('INSERT INTO oracle_documents (id, tier, created_at, source_file, superseded_by, superseded_at) VALUES (?, ?, ?, ?, ?, ?)', [id, tier, created ?? 0, `ψ/${id}.md`, by ?? null, at ?? null]);
  return sqlite;
}
const ids = (rs: Array<{ id?: string }>) => rs.map((r) => r.id);

test('default plan: archive (hidden), dream (ask) and every OFF tier are excluded; boost = enabled boost tiers only', () => {
  const plan = planTierSearch(tiers);
  expect([...plan.excluded].sort()).toEqual(['archive', 'bible', 'dream', 'experience', 'handoff', 'inbox', 'religion']);
  expect([...plan.boost].sort()).toEqual(['memory', 'principle', 'resonance']);
  expect(plan.explicit).toBe(false);
});

test('switching a boost tier on makes it searched and boosted', () => {
  const plan = planTierSearch(tiers.map((t) => (t.key === 'bible' ? { ...t, enabled: true } : t)));
  expect(plan.excluded.has('bible')).toBe(false);
  expect(plan.boost.has('bible')).toBe(true);
});

test('naming a tier reaches ask tiers, and archive even when its tab is off; any other off tier stays unread', () => {
  expect([...planTierSearch(tiers, 'dream').allowed!]).toEqual(['dream']);
  expect([...planTierSearch(tiers, 'archive').allowed!]).toEqual(['archive']);
  expect([...planTierSearch(tiers.map((t) => (t.key === 'archive' ? { ...t, enabled: false } : t)), ['archive']).allowed!]).toEqual(['archive']);
  expect([...planTierSearch(tiers, 'bible').allowed!]).toEqual([]);
  expect([...planTierSearch(tiers, 'all').allowed!].sort()).toEqual(['archive', 'dream', 'learning', 'memory', 'principle', 'resonance', 'retro']);
  expect(parseTierParam(' Resonance , retro,, ')).toEqual(['resonance', 'retro']);
  expect(parseTierParam(['a', 'b'])).toEqual(['a', 'b']);
  expect(parseTierParam('')).toBeNull();
  expect(parseSearchSort(undefined)).toBe('relevance');
  expect(parseSearchSort('tier')).toBe('tier');
  expect(parseSearchSort('loud')).toBeNull();
});

test('default search drops excluded tiers, keeps rows with no tier, boosts resonance x1.25 and re-sorts', () => {
  const sqlite = db([['b', 'resonance'], ['l', 'learning'], ['d', 'dream'], ['a', 'archive'], ['o', 'bible']]);
  const results = [{ id: 'l', score: 1 }, { id: 'd', score: 0.99 }, { id: 'b', score: 0.9 }, { id: 'a', score: 0.5 }, { id: 'o', score: 0.4 }, { id: 'unknown-row', score: 0.1 }];
  const out = applyTierSearch(sqlite, results, planTierSearch(tiers));
  expect(ids(out)).toEqual(['b', 'l', 'unknown-row']);
  expect(out[0].score).toBeCloseTo(1.125, 10);
  expect(out[1].score).toBe(1);
});

test('naming tiers keeps exactly those, and drops rows with no tier', () => {
  const sqlite = db([['b', 'resonance'], ['l', 'learning'], ['d', 'dream']]);
  const results = [{ id: 'l', score: 1 }, { id: 'd', score: 0.5 }, { id: 'b', score: 0.4 }, { id: 'x', score: 0.3 }];
  expect(ids(applyTierSearch(sqlite, results, planTierSearch(tiers, 'dream')))).toEqual(['d']);
  expect(ids(applyTierSearch(sqlite, results, planTierSearch(tiers, ['dream', 'learning'])))).toEqual(['l', 'd']);
});

test('sort=tier groups by ladder order then score; sort=newest by created_at; relevance keeps the score order', () => {
  const sqlite = db([['l1', 'learning', 10], ['l2', 'learning', 30], ['r1', 'retro', 20], ['p1', 'principle', 5]]);
  const results = [{ id: 'l1', score: 0.9 }, { id: 'l2', score: 0.8 }, { id: 'r1', score: 0.7 }, { id: 'p1', score: 0.1 }];
  expect(ids(applyTierSearch(sqlite, results, planTierSearch(tiers, undefined, 'tier')))).toEqual(['p1', 'l1', 'l2', 'r1']);
  expect(ids(applyTierSearch(sqlite, results, planTierSearch(tiers, undefined, 'newest')))).toEqual(['l2', 'r1', 'l1', 'p1']);
  // principle is boosted (0.1 x 1.25 = 0.125) but still below the rest, so the order is the score order
  expect(ids(applyTierSearch(sqlite, results, planTierSearch(tiers, undefined, 'relevance')))).toEqual(['l1', 'l2', 'r1', 'p1']);
});

test('a superseded hit folds into its live successor, which carries the chain oldest -> newest', () => {
  const sqlite = db([['v1', 'learning', 1, 'v2', 100], ['v2', 'learning', 2, 'v3', 200], ['v3', 'learning', 3]]);
  sqlite.run("INSERT INTO oracle_fts_content (c0, c1, c2) VALUES ('v3', 'Third version\nlive text', ''), ('v1', 'First version\nold', '')");
  const out = applyTierSearch(sqlite, [{ id: 'v1', score: 0.8 }], planTierSearch(tiers)) as Array<{ id: string; score: number; chain?: Array<{ id: string; title: string }>; live?: boolean; content?: string }>;
  expect(ids(out)).toEqual(['v3']);
  expect(out[0].chain!.map((c) => c.id)).toEqual(['v1', 'v2']);
  expect(out[0].chain![0].title).toBe('First version');
  expect(out[0].score).toBe(0.8);
  expect(out[0].content).toContain('live text');
  expect(out[0].live).toBeUndefined();
});

test('when the successor matched too, the two merge into one result with the better score', () => {
  const sqlite = db([['v1', 'learning', 1, 'v2', 100], ['v2', 'learning', 2]]);
  const out = applyTierSearch(sqlite, [{ id: 'v1', score: 0.9 }, { id: 'v2', score: 0.4 }], planTierSearch(tiers)) as Array<{ id: string; score: number; chain?: unknown[] }>;
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ id: 'v2', score: 0.9 });
  expect(out[0].chain).toHaveLength(1);
});

test('a lineage with no live end returns its newest note with live:false and the chain', () => {
  const sqlite = db([['v1', 'learning', 1, 'v2', 100], ['v2', 'learning', 2, 'gone', 200]]);
  const out = applyTierSearch(sqlite, [{ id: 'v1', score: 0.5 }], planTierSearch(tiers)) as Array<{ id: string; chain?: Array<{ id: string }>; live?: boolean }>;
  expect(ids(out)).toEqual(['v2']);
  expect(out[0].live).toBe(false);
  expect(out[0].chain!.map((c) => c.id)).toEqual(['v1', 'v2']);
});

test('a cycle does not hang: it ends with live:false', () => {
  const sqlite = db([['a', 'learning', 1, 'b', 100], ['b', 'learning', 2, 'a', 200]]);
  const out = applyTierSearch(sqlite, [{ id: 'a', score: 1 }], planTierSearch(tiers)) as Array<{ live?: boolean }>;
  expect(out).toHaveLength(1);
  expect(out[0].live).toBe(false);
});

test('tier=superseded returns the superseded notes themselves, each with its chain, and no live notes', () => {
  const sqlite = db([['v1', 'learning', 1, 'v2', 100], ['v2', 'learning', 2], ['x', 'learning', 3]]);
  const out = applyTierSearch(sqlite, [{ id: 'v1', score: 1 }, { id: 'v2', score: 0.9 }, { id: 'x', score: 0.8 }], planTierSearch(tiers, 'superseded')) as Array<{ id: string; chain?: unknown[] }>;
  expect(ids(out)).toEqual(['v1']);
  expect(out[0].chain).toHaveLength(2);   // v1, then the current note v2
});

test('a hit whose successor is archived is gone: the archive stays out of search, even by way of a trace', () => {
  const sqlite = db([['v1', 'learning', 1, 'v2', 100], ['v2', 'archive', 2]]);
  expect(applyTierSearch(sqlite, [{ id: 'v1', score: 1 }], planTierSearch(tiers))).toEqual([]);
});
