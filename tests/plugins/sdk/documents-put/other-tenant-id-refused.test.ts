// #3328: host.documents.put in tenant beta with an id acme already holds rewrote acme's row and moved it to beta. Plugin
// ids (plugin_<name>_<id>), source files and project are the same in every tenant, so the takeover guard let it through.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => {
  env = await openSdkTestDb();
  (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({}));
});
afterAll(() => env.close());

test('a put in another tenant with the same id is refused; the first tenant keeps its row', async () => {
  const { putPluginDocuments } = await import('@/plugins/sdk/documents-put.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  await runWithTenant('acme', () => putPluginDocuments('x', [{ id: 'book1', type: 'note', content: 'A' }]));
  const second = await runWithTenant('beta', () => putPluginDocuments('x', [{ id: 'book1', type: 'note', content: 'B' }]));
  expect(second.refused).toContain('plugin_x_book1');
  const row = env.dbMod.sqlite.prepare("SELECT tenant_id FROM oracle_documents WHERE id = 'plugin_x_book1'").get() as { tenant_id: string };
  expect(row.tenant_id).toBe('acme');
  const fts = env.dbMod.sqlite.prepare("SELECT content FROM oracle_fts WHERE id = 'plugin_x_book1'").get() as { content: string };
  expect(fts.content).toBe('A');
});
