import { afterAll, expect, test } from 'bun:test';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('indexing the same vaults again keeps the mark: same successor, same time, no flapping', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  const { rootB } = await noteInTwoVaults(sb);
  const before = documents(sb, "id LIKE 'retro_%'");

  await sb.index(rootB, { append: true });
  await sb.index(sb.vaults, { append: true });
  await sb.index(rootB, { append: true });

  expect(documents(sb, "id LIKE 'retro_%'")).toEqual(before);
  expect(before[1].superseded_by).toBe(before[0].id);
}, 60_000);
