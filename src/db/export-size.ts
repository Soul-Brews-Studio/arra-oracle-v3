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
