/** host.documents.bumpUsage with no tenant (#3316): only the default tenant's documents move, never another tenant's. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { createHost } from '@/plugins/sdk/host.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const uses = (id: string) => (env.dbMod.sqlite.prepare('SELECT usage_count AS n FROM oracle_documents WHERE id = ?').get(id) as { n: number }).n;

beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES ('doc-acme', 'learning', 'ψ/acme.md', '[]', ?, ?, ?, 'acme')").run(now, now, now);
});
afterAll(() => env.close());

test('outside any tenant the default tenant\'s document is bumped and acme\'s is not', async () => {
  const bump = createHost({ name: 'p', version: '1', dir: '/p', config: {}, host: { needs: ['documents.bumpUsage'] } }).documents!.bumpUsage!;
  expect(await bump(['doc-widget', 'doc-acme'])).toBe(1);
  expect(uses('doc-widget')).toBe(1);
  expect(uses('doc-acme')).toBe(0);
});
