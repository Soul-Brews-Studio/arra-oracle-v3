// Sums the per-table size queries that src/routes/export/stats.ts builds (SELECT count(*), sum(<json bytes>)).
// No imports, so the count worker can run it on its own thread and read-only connection: on a 4 GB database
// (12.4 M rows) the sum takes 17-37 s, too long for the server thread.
export type ExportSize = { rows: number; bytes: number };

export function measureExportSize(get: (query: string) => unknown, queries: string[]): ExportSize {
  let rows = 0;
  let bytes = 0;
  for (const query of queries) {
    let row: unknown;
    try {
      row = get(query);
    } catch (error) {
      if (/\bno such table\s*:/i.test(String(error instanceof Error ? error.message : error))) continue;
      throw error;
    }
    const [n, b] = Array.isArray(row) ? row : [(row as { n?: unknown })?.n, (row as { bytes?: unknown })?.bytes];
    rows += Number(n) || 0;
    bytes += Number(b) || 0;
  }
  return { rows, bytes };
}

/** Rows per table for GET /api/export/app/collections: one `SELECT count(*) AS n FROM <table> [WHERE tenant]` per
 *  [name, query], run on the count worker. A table that does not exist yet counts 0. */
export function countTableRows(get: (query: string) => unknown, queries: Array<[string, string]>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, query] of queries) {
    try {
      out[name] = Number((get(query) as { n?: unknown } | null)?.n) || 0;
    } catch (error) {
      if (!/\bno such table\s*:/i.test(String(error instanceof Error ? error.message : error))) throw error;
      out[name] = 0;
    }
  }
  return out;
}
