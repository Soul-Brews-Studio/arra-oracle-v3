import { resolveDataDir } from '@/config/data-dir.ts';
import { Database } from 'bun:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { seededRandom, splitPassageQuery } from './embedder-metrics.ts';

export type SampleDoc = { id: string; passage: string; query: string; queryStart: number; queryEnd: number };

export const MIN_TEXT_CHARS = 200;

export const defaultDbPath = () => process.env.ORACLE_DB_PATH?.trim() || join(resolveDataDir({ env: process.env, home: homedir() }).dir, 'oracle.db');

/**
 * Sample `n` documents from oracle_fts_content (c0 = document id, c1 = text) by seeded random rowid, read-only.
 * Texts under 200 characters, an id already taken and a passage identical to one already taken are skipped, so the
 * same seed on the same database gives the same documents and no two passages are the same text.
 */
export function sampleDocuments(dbPath: string, seed: number, n: number): { docs: SampleDoc[]; maxRowid: number; skipped: number } {
  const db = new Database(dbPath, { readonly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const maxRowid = (db.query('SELECT max(id) AS m FROM oracle_fts_content').get() as { m: number } | null)?.m ?? 0;
    if (maxRowid < 1) throw new Error(`oracle_fts_content in ${dbPath} is empty`);
    const byRowid = db.query('SELECT c0, c1 FROM oracle_fts_content WHERE id = ?');
    const random = seededRandom(seed);
    const docs: SampleDoc[] = [];
    const seenIds = new Set<string>();
    const seenPassages = new Set<string>();
    const tried = new Set<number>();
    let skipped = 0;
    while (docs.length < n && tried.size < maxRowid) {
      const rowid = 1 + Math.floor(random() * maxRowid);
      if (tried.has(rowid)) continue;
      tried.add(rowid);
      const row = byRowid.get(rowid) as { c0: unknown; c1: unknown } | null;
      if (!row || typeof row.c0 !== 'string' || typeof row.c1 !== 'string' || row.c1.length < MIN_TEXT_CHARS) { skipped += 1; continue; }
      const split = splitPassageQuery(row.c1);
      if (seenIds.has(row.c0) || seenPassages.has(split.passage) || !split.query.trim()) { skipped += 1; continue; }
      seenIds.add(row.c0);
      seenPassages.add(split.passage);
      docs.push({ id: row.c0, passage: split.passage, query: split.query, queryStart: split.queryStart, queryEnd: split.queryEnd });
    }
    if (docs.length < n) throw new Error(`only ${docs.length} usable documents in ${dbPath}, wanted ${n}`);
    return { docs, maxRowid, skipped };
  } finally {
    db.close();
  }
}
