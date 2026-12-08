/** Opaque tokens get a phrase clause so the exact marker outranks fragment-OR noise. Ported from 01059ab3 (tt3p, PR #3031). */
import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { buildFtsQuery } from '@/server/handlers.ts';
import { buildTenantFtsQuery } from '@/search/query.ts';
import { combineResults, sanitizeFtsQuery } from '@/tools/search/helpers.ts';
import { normalizeFtsScore } from '@/tools/search/helpers.ts';

describe('buildFtsMatchQuery', () => {
  test('opaque token: phrase clause first, fragment OR after; all three builders agree', () => {
    const want = '"PANE PID" OR "PANE" OR "PID"';
    expect(buildFtsMatchQuery('PANE-PID')).toBe(want);
    expect(buildFtsQuery('PANE-PID')).toBe(want);
    expect(buildTenantFtsQuery('PANE-PID')).toBe(want);
    expect(sanitizeFtsQuery('PANE-PID')).toBe(want);
  });

  test('natural queries and single tokens are unchanged; empty stays empty', () => {
    expect(buildFtsMatchQuery('pane')).toBe('"pane"');
    expect(buildFtsMatchQuery('how to deploy')).toBe('"how" OR "to" OR "deploy"');
    expect(buildFtsMatchQuery('   ---   ')).toBe('');
  });
});

describe('phrase clause lifts an opaque marker over fragment-heavy noise (real FTS5)', () => {
  function rankOfMarker(ftsQuery: string): number {
    const db = new Database(':memory:');
    db.run("CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61')");
    const docs: Array<[string, string]> = [
      ['marker', 'pane pid mapping note'],
      ['both-loose', 'a pane here and a pid there, discussed pane and pid separately many pane times pid'],
      ['spam-pane', 'pane pane pane pane pane pane pane pane pane pane layout resize split focus rotate'],
      ['spam-pid', 'pid pid pid pid pid pid pid pid process id table registry lookup handle'],
    ];
    for (const [id, content] of docs) db.run('INSERT INTO oracle_fts(id,content,concepts) VALUES(?,?,?)', [id, content, '']);
    const rows = db.query('SELECT id, rank AS score FROM oracle_fts WHERE oracle_fts MATCH ? ORDER BY rank LIMIT 20').all(ftsQuery) as Array<{ id: string; score: number }>;
    db.close();
    const fts = rows.map((r) => ({ id: r.id, type: 'x', content: '', source_file: '', concepts: [], source: 'fts' as const, score: normalizeFtsScore(r.score) }));
    return combineResults(fts, []).findIndex((r) => r.id === 'marker') + 1;
  }

  test('plain fragment-OR buries the marker; the shared builder ranks it #1', () => {
    expect(rankOfMarker('"PANE" OR "PID"')).toBeGreaterThan(1);
    expect(rankOfMarker(buildFtsQuery('PANE-PID'))).toBe(1);
  });
});
