/**
 * Removing a row only while it is still the row somebody read (#3436, `private-store move-old-rows`): id, text, every
 * metadata field (the space's stamp is one) and vector. Anything written over it since stays.
 */
export interface ExpectedRow { id: string; document: string; metadata: Record<string, unknown>; vector: number[] }

/** Equal for equal rows: field order does not count, and a vector counts as the 32-bit floats a store keeps. */
export const rowKey = ({ id, document, metadata, vector }: ExpectedRow): string =>
  JSON.stringify([id, document, Object.entries(metadata).sort(([x], [y]) => x.localeCompare(y)), Array.from(Float32Array.from(vector))]);

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/**
 * LanceDB has no transaction around a read and a removal, so the removal names the text and metadata it read: a row written
 * over in between does not match it. Returns how many rows went.
 */
export async function removeUnchangedRows(table: any, expected: ExpectedRow[]): Promise<number> {
  const wanted = new Set(expected.map(rowKey));
  let removed = 0;
  for (let i = 0; i < expected.length; i += 20) {
    const ids = expected.slice(i, i + 20).map((row) => quoted(row.id)).join(', ');
    const stored: any[] = await table.query().where(`id IN (${ids})`).toArray();
    const same = stored.filter((row) => wanted.has(rowKey({ id: row.id, document: row.text, metadata: JSON.parse(row.metadata || '{}'), vector: Array.from(row.vector) })));
    if (same.length === 0) continue;
    const before = await table.countRows();
    await table.delete(same.map((row) => `(id = ${quoted(row.id)} AND text = ${quoted(row.text)} AND metadata = ${quoted(row.metadata)})`).join(' OR '));
    removed += before - await table.countRows();
  }
  return removed;
}
