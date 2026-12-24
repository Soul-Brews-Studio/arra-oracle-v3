import { afterAll, expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('the same note in a second vault is written, and marked superseded by the first-indexed copy', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);

  const retro = documents(sb, "id LIKE 'retro_%'");
  expect(retro).toHaveLength(2);
  const [first, copy] = retro;
  expect(first.id).toContain('/Acme/one/');
  expect(copy.id).toContain('/Acme/two/');
  // every vault stays complete: both rows exist with their own project and text
  expect(first.project).not.toBe(copy.project);
  expect(sb.texts()[copy.id]).toBe(sb.texts()[first.id]);
  expect(first.superseded_by).toBeNull();
  expect(copy).toMatchObject({ superseded_by: first.id, superseded_reason: DUP_REASON });
  expect(copy.superseded_at).toBeGreaterThan(0);
}, 60_000);
