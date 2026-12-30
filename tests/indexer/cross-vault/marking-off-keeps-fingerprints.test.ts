import { afterAll, expect, test } from 'bun:test';
import { documents, noteInTwoVaults, sandbox, sql } from './harness.ts';

test('ORACLE_INDEX_CROSS_VAULT_DUPLICATES=0 marks nothing but still records the fingerprints', async () => {
  const sb = await sandbox();
  afterAll(() => { delete process.env.ORACLE_INDEX_CROSS_VAULT_DUPLICATES; sb.cleanup(); });
  process.env.ORACLE_INDEX_CROSS_VAULT_DUPLICATES = '0';
  await noteInTwoVaults(sb);

  expect(documents(sb, "id LIKE 'retro_%'").map((r) => r.superseded_by)).toEqual([null, null]);
  const fp = sql<{ fingerprint: string }>(sb, "SELECT fingerprint FROM oracle_text_fingerprint WHERE doc_id LIKE 'retro_%'");
  expect(fp).toHaveLength(2);
  expect(fp[0].fingerprint).toBe(fp[1].fingerprint);
}, 60_000);
