/** Kill switches: ORACLE_INDEX_FORCE=1 and ORACLE_INDEX_SKIP_UNCHANGED=0 write every chunk again, as before the change. */
import { afterEach, expect, test } from 'bun:test';
import { makeHarness, pause, restoreHarness, rows, runIndex, writeVault } from './support.ts';

afterEach(() => { delete process.env.ORACLE_INDEX_FORCE; delete process.env.ORACLE_INDEX_SKIP_UNCHANGED; restoreHarness(); });
const indexedAt = (path: string) => rows<{ indexed_at: number }>(path, 'SELECT indexed_at FROM oracle_documents ORDER BY id').map((r) => r.indexed_at);

for (const [name, value] of [['ORACLE_INDEX_FORCE', '1'], ['ORACLE_INDEX_SKIP_UNCHANGED', '0']] as const) {
  test(`${name}=${value}: an unchanged vault is written again`, async () => {
    const h = makeHarness('force');
    writeVault(h);
    await runIndex(h);
    const first = indexedAt(h.dbPath);
    process.env[name] = value;
    await pause();
    await runIndex(h);
    const second = indexedAt(h.dbPath);
    expect(second.length).toBe(first.length);
    expect(second.every((t, i) => t > first[i])).toBe(true);
    expect(rows<{ index_hash: string }>(h.dbPath, 'SELECT index_hash FROM oracle_documents').every((r) => r.index_hash.startsWith('sha256:'))).toBe(true);
  }, 60_000);
}
