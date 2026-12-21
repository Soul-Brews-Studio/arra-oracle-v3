// Studio's "Everything" (#3299): GET /api/list with X-Oracle-Tenant: * reaches every space's notes, the count agrees with
// the Space picker (the sum of each space's own count), and every row says which space it came from. Before, Everything
// sent no tenant header: the same path in two spaces was folded into one note, and no row carried its space.
import { expect, test } from 'bun:test';
import { ask, COUNTS, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

const perSpace = async (group: boolean) => {
  let sum = 0;
  for (const tenant of Object.keys(COUNTS)) sum += (await ask(`/api/list?group=${group}&limit=1`, { 'X-Oracle-Tenant': tenant })).body.total;
  return sum;
};

test('the Everything total is the sum of every space, grouped by file or not', async () => {
  for (const group of [true, false]) {
    const all = await ask(`/api/list?group=${group}&limit=100`, EVERYTHING);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(await perSpace(group));
    expect(all.body.total).toBe(18);
    expect(all.body.results).toHaveLength(18);
  }
});

test('each row carries its tenant, and one path held by three spaces is three notes', async () => {
  const { body } = await ask('/api/list?limit=100', EVERYTHING);
  const tenants = new Map<string, number>();
  for (const row of body.results) tenants.set(row.tenant, (tenants.get(row.tenant) ?? 0) + 1);
  expect(Object.fromEntries(tenants)).toEqual(COUNTS);
  expect(body.allSpaces).toBe(true);
  const focus = body.results.filter((row: { source_file: string }) => row.source_file === 'ψ/inbox/focus.md');
  expect(focus.map((row: { tenant: string }) => row.tenant).sort()).toEqual(['blue-river', 'cedar', 'default']);
});
