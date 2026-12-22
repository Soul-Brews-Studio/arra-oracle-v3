// #3388: GET /api/vector/export/progress counts what the export itself returns. The store is shared by every space, so a named
// space's progress never carries the whole store's count.
import { expect, test } from 'bun:test';
import { ask, CEDAR, exportIds, ROWS } from '@tests/_support/vector-tenant-kit.ts';

const totals = (body: string): number[] => [...body.matchAll(/^data: (.+)$/gm)].map((m) => JSON.parse(m[1]).total as number);

test('progress as cedar: every total is cedar\'s own count, the one row its export returns', async () => {
  const res = await ask('/api/vector/export/progress?collection=local', CEDAR);
  expect(res.status).toBe(200);
  const own = exportIds((await ask('/api/vector/export?format=json&collection=local', CEDAR)).text).length;
  expect(own).toBe(1);
  expect(totals(res.text).length).toBeGreaterThan(1);
  expect(new Set(totals(res.text))).toEqual(new Set([own]));
  expect(res.text).toContain('"status":"completed","processed":1,"total":1');
});

test('progress with no header: the final total is what the default export returns, not the private or tagged rows', async () => {
  const res = await ask('/api/vector/export/progress?collection=local');
  const own = exportIds((await ask('/api/vector/export?format=json&collection=local')).text).length;
  expect(own).toBeLessThan(ROWS.length);
  expect(totals(res.text).at(-1)).toBe(own);
});
