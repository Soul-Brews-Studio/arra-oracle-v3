import { afterAll, expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { learningInTwoVaults, learningRows, sandbox } from './harness.ts';

test('a chunk of exactly 40 characters is marked: the minimum is 40, not 41', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await learningInTwoVaults(sb, 'x'.repeat(40));

  const [first, copy] = learningRows(sb);
  expect(sb.texts()[first.id].trim()).toHaveLength(40);
  expect(first.superseded_by).toBeNull();
  expect(copy).toMatchObject({ superseded_by: first.id, superseded_reason: DUP_REASON });
}, 60_000);
