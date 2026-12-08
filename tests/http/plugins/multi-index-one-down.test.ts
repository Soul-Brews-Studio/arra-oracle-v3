/** One source being down never hides another's entries: the other answers, and a warning names the one that failed. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const up = env.serve(indexOf(plug('alpha')));
const down = env.serve(indexOf(plug('beta')));
down.down();
afterAll(() => env.restore());

test('the live source lists, the dead one is empty with a warning', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'dead', url: down.url }, { name: 'live', url: up.url }], includeDefault: false });
  const { status, json } = await env.get();
  expect(status).toBe(200);
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['alpha']);
  expect(json.warnings).toHaveLength(1);
  expect(json.warnings[0]).toContain('[dead]');
  expect(json.indexes.map((i: { name: string; from: string; count: number }) => [i.name, i.from, i.count])).toEqual([['dead', 'none', 0], ['live', 'network', 1]]);
});
