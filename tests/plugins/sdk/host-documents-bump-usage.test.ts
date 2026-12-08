/** host.documents.bumpUsage (#3153): the usage count a search adds, for the active tenant's existing documents only. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHost } from '@/plugins/sdk/host.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const row = (id: string) => env.dbMod.sqlite.prepare('SELECT usage_count AS n, last_accessed_at AS at FROM oracle_documents WHERE id = ?').get(id) as { n: number; at: number | null };
const hostWith = (needs: string[]) => createHost({ name: 'p', version: '1', dir: '/p', config: {}, host: { needs } });

beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  env.dbMod.sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
  env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES ('doc-acme', 'learning', 'ψ/acme.md', '[]', ?, ?, ?, 'acme')").run(now, now, now);
});
afterAll(() => env.close());

describe('host.documents.bumpUsage', () => {
  test('is there for `documents` and for `documents.bumpUsage`, and for no other documents.* name', () => {
    expect(typeof hostWith(['documents']).documents?.bumpUsage).toBe('function');
    expect(Object.keys(hostWith(['documents.bumpUsage']).documents ?? {})).toEqual(['bumpUsage']);
    expect(hostWith(['documents.search']).documents?.bumpUsage).toBeUndefined();
  });

  test('adds one use and stamps last_accessed_at, once per id however many times it is listed', async () => {
    const before = row('doc-widget');
    expect(before.n).toBe(0);
    const bumped = await hostWith(['documents.bumpUsage']).documents!.bumpUsage!(['doc-widget', 'doc-widget', 'no-such-doc', '']);
    expect(bumped).toBe(1);
    expect(row('doc-widget').n).toBe(1);
    expect(row('doc-widget').at).toBeGreaterThan(0);
    expect(row('doc-other').n).toBe(0);
  });

  test('is core\'s own bump: the same column logDocumentAccess moves', async () => {
    const { bumpDocumentUsage } = await import('@/server/logging.ts');
    const start = row('doc-other').n;
    bumpDocumentUsage('doc-other');
    await hostWith(['documents.bumpUsage']).documents!.bumpUsage!(['doc-other']);
    expect(row('doc-other').n).toBe(start + 2);
  });

  test('inside a tenant only that tenant\'s documents move', async () => {
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    const bump = hostWith(['documents.bumpUsage']).documents!.bumpUsage!;
    const widget = row('doc-widget').n;
    expect(await runWithTenant('acme', () => bump(['doc-widget', 'doc-acme']))).toBe(1);
    expect(row('doc-acme').n).toBe(1);
    expect(row('doc-widget').n).toBe(widget);
  });

  test('empty list is zero; a list that is not strings is refused', async () => {
    const bump = hostWith(['documents.bumpUsage']).documents!.bumpUsage!;
    expect(await bump([])).toBe(0);
    await expect(bump([1 as never])).rejects.toThrow('needs an array of document ids');
  });
});
