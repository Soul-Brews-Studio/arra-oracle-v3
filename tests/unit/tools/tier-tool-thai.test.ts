// Thai text round-trips through oracle_remember (#3432): saved in Thai, found by a Thai query.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { ctx, parse, remember, restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { handleSearch } from '@/tools/search.ts';

afterAll(restoreEnv);
const THAI = 'จำไว้ว่าคุณแม่ชอบดื่มชาเขียวตอนเช้า';

test('the file holds the Thai text and a Thai query finds it in the memory tier', async () => {
  const saved = parse(await remember({ text: THAI, said_by: 'แนท' }));
  expect(fs.readFileSync(saved.file, 'utf-8')).toContain(THAI);
  const found = parse(await handleSearch(ctx, { query: 'ชาเขียว', mode: 'fts', limit: 10, tier: 'memory' })).results as Array<{ id: string; content: string }>;
  expect(found.map((r) => r.id)).toEqual([saved.id]);
  expect(found[0].content).toContain('ชาเขียว');
});
