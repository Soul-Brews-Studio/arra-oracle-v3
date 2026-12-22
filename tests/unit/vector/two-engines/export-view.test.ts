// #3458, gate B7 on both engines: what an export hands each reader, out of the same stored rows.
import '@tests/_support/own-data-dir.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createTenantFetch, runWithTenant } from '@/middleware/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { seedSpaces } from '@tests/plugins/sdk/_stamped-store.ts';
import { doc, ENGINES, freshDir, openStore } from '@tests/_support/two-engines-kit.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

/** What `work` sees inside an all-spaces (`*`) request the gate let through. */
async function allSpaces<T>(work: () => T): Promise<T> {
  let seen: T | undefined;
  await createTenantFetch(() => { seen = work(); return new Response(); }, () => null)(new Request('http://t.invalid', { headers: { 'X-Oracle-Tenant': '*' } }));
  return seen as T;
}

for (const engine of ENGINES) describe(engine, () => {
  test('a named space, no header and `*` each get their own view, rows in step; `*` never a private space', async () => {
    const { tenantDump } = await import('@/routes/vector/export-model.ts');
    const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'maple' });
    const store = openStore(engine, freshDir(engine));
    // cedar-1 and maple-1 are notes of those spaces (seedSpaces); memory:d has no note row.
    await store.addDocuments([doc('cedar-1', 'cedar'), doc('maple-1', 'maple'), doc('memory:d', 'default')]);
    const all = await store.getAllEmbeddings(10);
    const view = (seen: ReturnType<typeof tenantDump>) => {
      expect([seen.embeddings.length, seen.metadatas.length]).toEqual([seen.ids.length, seen.ids.length]);
      return [...seen.ids].sort();
    };
    expect(view(runWithTenant('cedar', () => tenantDump(all, 'shared')))).toEqual(['cedar-1']);
    expect(view(runWithTenant(undefined, () => tenantDump(all, 'shared')))).toEqual(['memory:d']);
    expect(view(await allSpaces(() => tenantDump(all, 'shared')))).toEqual(['cedar-1', 'memory:d']);
    await store.close();
    undo();
  });
});
