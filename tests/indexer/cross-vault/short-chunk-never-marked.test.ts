import { afterAll, expect, test } from 'bun:test';
import { DUP_MIN_CHARS } from '@/indexer/text-fingerprint.ts';
import { learningInTwoVaults, learningRows, sandbox } from './harness.ts';

test('a chunk under 40 characters is never marked, however many vaults hold it', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  expect(DUP_MIN_CHARS).toBe(40);
  const body = 'yo, pinged';
  await learningInTwoVaults(sb, body);

  const rows = learningRows(sb);
  expect(rows).toHaveLength(2);
  expect(sb.texts()[rows[0].id].trim().length).toBeLessThan(DUP_MIN_CHARS);
  expect(rows.map((r) => r.superseded_by)).toEqual([null, null]);
}, 60_000);
