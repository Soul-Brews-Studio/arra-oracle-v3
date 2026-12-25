// #3466: more than 10,000 parts match in a named space: `matched` is a floor and says so.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { dbMod, insert } from '@tests/_support/all-spaces-kit.ts';

const { default: routes } = await import('@/routes/search/routes.gen.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const app = new Elysia().use(routes);
dbMod.sqlite.transaction(() => {
  for (let i = 0; i < 10_001; i++) {
    insert(`many-${i}`, 'cedar', `ψ/memory/many-${i % 40}.md`, 1_700_000_000_000 + i);
    dbMod.sqlite.prepare('UPDATE oracle_fts SET content = ? WHERE id = ?').run('bistort', `many-${i}`);
  }
})();

test.each(['fts', 'hybrid'])('mode=%s', async (mode) => {
  const ask = () => app.handle(new Request(`http://localhost/api/search?q=bistort&mode=${mode}`));
  const body = await (await runWithTenant('cedar', ask)).json();
  expect(body.matched).toBe(10_000);
  expect(body.matchedCapped).toBe(true);
  expect(body).not.toHaveProperty('totalCapped'); // `total` is what the pages hold
}, 30_000);
