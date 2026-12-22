/**
 * #3436: the phrase query and the main one are one statement in FTS5's own rank order. An expression in ORDER BY made
 * SQLite read every matching note and sort them in a temp B-tree: seconds instead of 0.13 s on 250,000 notes.
 */
import { Database } from 'bun:sqlite';
import { expect, spyOn, test } from 'bun:test';
import { SURFACES, putBoth, sqlite } from '@tests/_support/thai-search-kit.ts';

putBoth({ exact: 'วันเสาร์ล้างแอร์ห้องนอน', words: 'นอน ห้อง แอร์ ล้าง' });

for (const [name, ask] of SURFACES) test(`${name}: two runs of one statement, no temp B-tree for ORDER BY`, async () => {
  const runs: Array<{ sql: string; match: string }> = [];
  const real = Database.prototype.prepare;
  const spy = spyOn(Database.prototype, 'prepare').mockImplementation(function (this: Database, sql: string) {
    const stmt = real.call(this, sql);
    if (!/oracle_fts MATCH \?[\s\S]*ORDER BY/.test(sql)) return stmt;
    return { all: (...args: unknown[]) => { runs.push({ sql, match: String(args[0]) }); return stmt.all(...args as never[]); } };
  } as never);
  try { expect((await ask('ล้างแอร์ห้องนอน')).ids).toEqual(['exact', 'words']); } finally { spy.mockRestore(); }

  expect(runs.map((run) => run.match)).toEqual(['"ล้าง แอร์ ห้อง นอน"', '"ล้าง แอร์ ห้อง นอน" OR "ล้าง" OR "แอร์" OR "ห้อง" OR "นอน"']);
  expect(runs[0].sql).toBe(runs[1].sql);
  const plan = (sqlite.prepare(`EXPLAIN QUERY PLAN ${runs[0].sql}`).all() as Array<{ detail: string }>).map((row) => row.detail);
  expect(plan[0]).toMatch(/^SCAN f VIRTUAL TABLE INDEX 32:/); // 32 = FTS5 returns the rows in rank order
  expect(plan.join('\n')).not.toContain('TEMP B-TREE');
});
