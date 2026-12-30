/** #3383: POST /api/vault/sync refuses a private-space caller (the vault is shared). */
import { expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import vaultSyncRoute from '@/routes/vault/sync.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';

test('private-space caller gets 403 and migrate never runs', async () => {
  const migrate = mock(() => ({ reposFound: 0, filesCopied: 0, repos: [], skipped: [], symlinked: [] }));
  const app = new Elysia().use(vaultSyncRoute.with({ migrate, spawnIndexer: () => {} }));
  const res = await runWithTenant('relic', () =>
    app.handle(new Request('http://localhost/api/vault/sync', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dryRun: true }),
    })));
  expect(res.status).toBe(403);
  expect(((await res.json()) as any).ok).toBe(false);
  expect(migrate).not.toHaveBeenCalled();
});
