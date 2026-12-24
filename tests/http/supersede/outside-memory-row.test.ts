// Supersede and a stored note whose file is not under the root's ψ/memory (a note under ψ/outbox, a note in a project
// folder, a plugin's document): POST /api/supersede/document, the oracle_supersede arguments mapped by the MCP proxy,
// and PUT /api/learn/:id with supersededBy all mark the row and leave its path as its writer gave it.
import { expect, test } from 'bun:test';
import { dbMod, OUTSIDE, routesOf, row, seed } from '@tests/_support/note-writers-kit.ts';

const { default: supersedeRoutes } = await import('@/routes/supersede/routes.gen.ts');
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { proxyRequestForTool } = await import('@/mcp/http-proxy.ts');
const supersede = routesOf(supersedeRoutes);
const learn = routesOf(learnRoutes);
const [outbox, vault, plugin] = OUTSIDE;
for (const doc of OUTSIDE) seed(doc);
seed({ id: 'learning_successor', sourceFile: 'ψ/memory/learnings/successor.md', createdBy: 'oracle_learn' });

test('POST /api/supersede/document marks a note under ψ/outbox', async () => {
  const res = await supersede('POST', '/api/supersede/document', { oldId: outbox.id, newId: 'learning_successor', reason: 'rewritten' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toMatchObject({ success: true, old_id: outbox.id, new_id: 'learning_successor' });
  expect(row(outbox.id)).toMatchObject({ superseded_by: 'learning_successor', source_file: outbox.sourceFile });
  const logged = dbMod.sqlite.prepare('SELECT old_path, new_path FROM supersede_log WHERE old_id = ?').get(outbox.id);
  expect(logged).toEqual({ old_path: outbox.sourceFile, new_path: 'ψ/memory/learnings/successor.md' });
});

test('the oracle_supersede arguments, mapped by the MCP proxy, mark a note in a project folder', async () => {
  const mapped = proxyRequestForTool('oracle_supersede', { oldId: vault.id, newId: 'learning_successor' })!;
  expect(mapped).toMatchObject({ method: 'POST', path: '/api/supersede/document' });
  const res = await supersede(mapped.method, mapped.path, mapped.body, { 'x-arra-client': 'mcp' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(vault.id)).toMatchObject({ superseded_by: 'learning_successor', source_file: vault.sourceFile });
});

test('PUT /api/learn/:id with supersededBy marks a plugin\'s document', async () => {
  const res = await learn('PUT', `/api/learn/${plugin.id}`, { supersededBy: 'learning_successor', supersededReason: 'a later edition' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(plugin.id)).toMatchObject({ superseded_by: 'learning_successor', source_file: plugin.sourceFile });
});

test('a note under ψ/memory may be superseded by one that is not', async () => {
  seed({ id: 'learning_older', sourceFile: 'ψ/memory/learnings/older.md', createdBy: 'oracle_learn' });
  seed({ id: 'learning_outbox_newer', sourceFile: 'ψ/outbox/newer.md', createdBy: 'indexer' });
  const res = await supersede('POST', '/api/supersede/document', { oldId: 'learning_older', newId: 'learning_outbox_newer' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row('learning_older')).toMatchObject({ superseded_by: 'learning_outbox_newer' });
});
