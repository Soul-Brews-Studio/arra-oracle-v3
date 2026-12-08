/** host.documents.learn takes { id, sourceFile, createdBy } and writes under the active tenant (#3142): the row core's session summary writes. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let docs: ReturnType<typeof import('@/plugins/sdk/documents.ts').createHostDocuments>;
let runWithTenant: typeof import('@/middleware/tenant.ts').runWithTenant;
const savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;

beforeAll(async () => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1'; // learn queues its embedding: no vector engine in a unit test
  env = await openSdkTestDb();
  const ctx = { db: env.dbMod.db, sqlite: env.dbMod.sqlite, repoRoot: env.repoRoot, vectorStatus: 'connected', version: 'test' } as never;
  const mod = await import('@/plugins/sdk/documents.ts');
  mod.setHostDocumentsContext(async () => ctx);
  docs = mod.createHostDocuments({ search: true, get: true, list: true, learn: true, supersede: true, index: false });
  ({ runWithTenant } = await import('@/middleware/tenant.ts'));
});
afterAll(() => {
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
  env.close();
});

const row = (id: string) => env.dbMod.sqlite.prepare('SELECT id, tenant_id, type, source_file, concepts, created_by, origin, project FROM oracle_documents WHERE id = ?').get(id) as Record<string, unknown> | null;
const summaryInput = (session: string, tenantId?: string) => ({
  pattern: 'Shipped the host gaps.\nSecond line.',
  source: 'session-summary from rex',
  concepts: ['session-summary', `session-${session}`, 'oracle-rex'],
  id: tenantId ? `session-summary_${tenantId}_${session}` : `session-summary_${session}`,
  sourceFile: tenantId ? `ψ/memory/session-summaries/${tenantId}/${session}.md` : `ψ/memory/session-summaries/${session}.md`,
  createdBy: 'session_summary',
});

describe('host.documents.learn with an identity', () => {
  test('the document row equals the one core\'s session summary writes (id, file, created_by, tenant, concepts), default and tenant', async () => {
    const { persistSessionSummary } = await import('@/routes/sessions/store.ts');
    for (const tenantId of [undefined, 'acme']) {
      const viaCore = runWithTenant(tenantId, () => persistSessionSummary('core-1', 'Shipped the host gaps.\nSecond line.', 'rex'));
      const viaHost = await runWithTenant(tenantId, () => docs.learn!(summaryInput('host-1', tenantId))) as { success: boolean; id: string; file: string };
      expect(viaHost.success).toBe(true);
      expect(viaHost.id).toBe(summaryInput('host-1', tenantId).id);
      const core = row(viaCore.learning_id)!;
      const host = row(viaHost.id)!;
      const same = (r: Record<string, unknown>, session: string) => JSON.parse(JSON.stringify(r).replaceAll(session, 'S'));
      expect(same(host, 'host-1')).toEqual(same(core, 'core-1'));
      expect(host).toMatchObject({ tenant_id: tenantId ?? 'default', created_by: 'session_summary', type: 'learning' });
      expect(host.source_file).toBe(summaryInput('host-1', tenantId).sourceFile);
      expect(viaHost.file).toBe(path.join(env.repoRoot, summaryInput('host-1', tenantId).sourceFile)); // core writes under the same root
      expect(fs.readFileSync(viaHost.file, 'utf-8')).toContain('id: ' + viaHost.id);
      expect(env.dbMod.sqlite.prepare('SELECT concepts FROM oracle_fts WHERE id = ?').get(viaHost.id)).toEqual({ concepts: 'session-summary session-host-1 oracle-rex' });
    }
  });

  test('a document written as tenant "a" is not visible to tenant "b", and lands in "a" (not default)', async () => {
    await runWithTenant('a', () => docs.learn!({ pattern: 'Only a knows this zebra fact.', id: 'only-a', sourceFile: 'ψ/memory/a/only-a.md' }));
    expect(row('only-a')?.tenant_id).toBe('a');
    const list = async (tenant: string) => ((await runWithTenant(tenant, () => docs.list!({ limit: 100 }))) as { documents: Array<{ id: string }> }).documents.map((d) => d.id);
    expect(await list('a')).toContain('only-a');
    expect(await list('b')).not.toContain('only-a');
  });

  test('with no identity the call is what it was (learning_<date>_<slug>, created_by oracle_learn) but takes the active tenant', async () => {
    const out = await runWithTenant('acme', () => docs.learn!({ pattern: 'Plain learning about kiwis.' })) as { id: string };
    expect(out.id).toMatch(/^learning_\d{4}-\d\d-\d\d_/);
    expect(row(out.id)).toMatchObject({ tenant_id: 'acme', created_by: 'oracle_learn' });
    const none = await docs.learn!({ pattern: 'Plain learning about plums.' }) as { id: string };
    expect(row(none.id)).toMatchObject({ tenant_id: 'default', created_by: 'oracle_learn' });
  });

  test('a created_by alone keeps core\'s default id and file', async () => {
    const out = await docs.learn!({ pattern: 'Marked learning about figs.', createdBy: 'my_plugin' }) as { id: string; file: string };
    expect(out.id).toMatch(/^learning_/);
    expect(row(out.id)).toMatchObject({ created_by: 'my_plugin' });
    expect(out.file).toContain(`${path.sep}learnings${path.sep}`);
  });

  test('an id or file already taken throws core\'s "File already exists: <name>" and writes nothing', async () => {
    await docs.learn!({ pattern: 'First.', id: 'dup-1', sourceFile: 'ψ/memory/dup/dup-1.md' });
    await expect(docs.learn!({ pattern: 'Again.', id: 'dup-1', sourceFile: 'ψ/memory/dup/other.md' })).rejects.toThrow('File already exists: other.md');
    await expect(docs.learn!({ pattern: 'Again.', id: 'dup-2', sourceFile: 'ψ/memory/dup/dup-1.md' })).rejects.toThrow('File already exists: dup-1.md');
    expect(row('dup-2')).toBeNull();
    expect(fs.existsSync(path.join(env.repoRoot, 'ψ/memory/dup/other.md'))).toBe(false);
  });

  test('an unsafe id, file or created_by is refused before anything is written', async () => {
    await expect(docs.learn!({ pattern: 'x', id: '../escape' })).rejects.toThrow('Invalid learning id');
    await expect(docs.learn!({ pattern: 'x', id: 'ok-id', sourceFile: '../escape.md' })).rejects.toThrow('Invalid learning sourceFile');
    await expect(docs.learn!({ pattern: 'x', id: 'ok-id', sourceFile: '/etc/passwd' })).rejects.toThrow('Invalid learning sourceFile');
    await expect(docs.learn!({ pattern: 'x', createdBy: 'a b' })).rejects.toThrow('Invalid learning createdBy');
    expect(row('ok-id')).toBeNull();
  });
});
