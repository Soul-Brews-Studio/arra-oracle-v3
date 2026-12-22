/**
 * `notes strip-snippets` (#3456): search_log.results of older builds holds the first words of up to five notes. Each entry keeps
 * its id, type and score; everything else goes. A value that is not a list of entries is counted and left alone.
 */
import type { Database } from 'bun:sqlite';
import { hasTable } from '@/indexer/remove-documents.ts';
import type { TableCount } from './counts.ts';
import { shortPause, type BatchOptions } from './clean.ts';

const KEEP = new Set(['id', 'type', 'score']);
type LogRow = { id: number; space: string; results: string };

/** The value without note text, null when it holds none, 'unreadable' when it is not a list of entries. */
export function withoutText(stored: string): string | null | 'unreadable' {
  let rows: unknown;
  try { rows = JSON.parse(stored); } catch { return 'unreadable'; }
  if (!Array.isArray(rows) || rows.some((row) => row === null || typeof row !== 'object' || Array.isArray(row))) return 'unreadable';
  if (rows.every((row) => Object.keys(row).every((key) => KEEP.has(key)))) return null;
  return JSON.stringify(rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => KEEP.has(key)))));
}

function* pages(sqlite: Database, size: number): Generator<LogRow[]> {
  if (!hasTable(sqlite, 'search_log')) return;
  const page = sqlite.query('SELECT id, tenant_id AS space, results FROM search_log WHERE id > ? AND results IS NOT NULL ORDER BY id LIMIT ?');
  for (let after = -1; ;) {
    const rows = page.all(after, size) as LogRow[];
    if (rows.length > 0) yield rows;
    if (rows.length < size) return;
    after = rows[rows.length - 1]!.id;
  }
}

export function countSnippets(sqlite: Database): { withText: TableCount[]; unreadable: number } {
  const spaces = new Map<string, number>();
  let unreadable = 0;
  for (const rows of pages(sqlite, 1000)) {
    for (const row of rows) {
      const next = withoutText(row.results);
      if (next === 'unreadable') unreadable++;
      else if (next !== null) spaces.set(row.space, (spaces.get(row.space) ?? 0) + 1);
    }
  }
  return { withText: [...spaces].sort(([a], [b]) => a.localeCompare(b)).map(([space, rows]) => ({ table: 'search_log', space, rows })), unreadable };
}

export async function stripSnippets(sqlite: Database, { batch = 500, pause = shortPause }: BatchOptions = {}): Promise<void> {
  const update = sqlite.query('UPDATE search_log SET results = ? WHERE id = ?');
  for (const rows of pages(sqlite, batch)) {
    const changed = rows.map((row) => ({ id: row.id, next: withoutText(row.results) })).filter((row) => row.next !== null && row.next !== 'unreadable');
    if (changed.length === 0) continue;
    sqlite.transaction(() => { for (const row of changed) update.run(row.next, row.id); }).immediate();
    await pause();
  }
}
