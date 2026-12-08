/** host.entities (#3153): the entity-link signal and the vector boost, over oracle_entity_links, tenant-aware. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostEntities } from '@/plugins/sdk/entities.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => {
  env = await openSdkTestDb();
  const { entityKey } = await import('@/search/entity-ranking.ts');
  const now = Date.now();
  env.dbMod.sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
  env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES ('doc-acme', 'learning', 'ψ/acme.md', '[]', ?, ?, ?, 'acme')").run(now, now, now);
  const link = env.dbMod.sqlite.prepare('INSERT INTO oracle_entity_links (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  link.run('l1', 'default', 'doc-widget', 'Widget', entityKey('Widget'), 1, now, now);
  link.run('l2', 'acme', 'doc-acme', 'Widget', entityKey('Widget'), 2, now, now);
});
afterAll(() => env.close());

describe('host.entities.signals', () => {
  test('a candidate linked to an entity of the query gets a score and its matches; the others are absent', async () => {
    const signals = await createHostEntities().signals(['doc-widget', 'doc-other'], 'widget handbook');
    expect([...signals.keys()]).toEqual(['doc-widget']);
    expect(signals.get('doc-widget')).toEqual({ score: 1, matches: ['Widget'] });
  });

  test('no tenant narrows to none by default (every tenant); a tenant string narrows to it; null is none', async () => {
    const entities = createHostEntities();
    expect([...(await entities.signals(['doc-widget', 'doc-acme'], 'widget')).keys()].sort()).toEqual(['doc-acme', 'doc-widget']);
    expect([...(await entities.signals(['doc-widget', 'doc-acme'], 'widget', { tenant: 'acme' })).keys()]).toEqual(['doc-acme']);
    expect([...(await entities.signals(['doc-widget', 'doc-acme'], 'widget', { tenant: null })).keys()].sort()).toEqual(['doc-acme', 'doc-widget']);
  });

  test('inside a tenant the active tenant is the default', async () => {
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    const signals = await runWithTenant('acme', () => createHostEntities().signals(['doc-widget', 'doc-acme'], 'widget'));
    expect([...signals.keys()]).toEqual(['doc-acme']);
    expect(signals.get('doc-acme')?.score).toBe(1);
  });

  test('is the same answer as core\'s function with the acronym-expanded query (what the fanout calls)', async () => {
    const { entitySignalsForCandidates } = await import('@/search/entity-ranking.ts');
    const { augmentQueryWithAcronyms } = await import('@/search/acronyms.ts');
    const query = 'widget API';
    const expected = entitySignalsForCandidates(env.dbMod.sqlite, ['doc-widget'], augmentQueryWithAcronyms(query), undefined);
    expect(await createHostEntities().signals(['doc-widget'], query)).toEqual(expected);
  });
});

describe('host.entities.boost', () => {
  test('lifts a linked hit and leaves an unlinked one, as GET /api/vector/search does', async () => {
    const { applyVectorEntityBoost } = await import('@/routes/vector/entity-boost.ts');
    const hits = [{ id: 'doc-widget', score: 0.5 }, { id: 'doc-other', score: 0.5 }];
    const boosted = await createHostEntities().boost(hits, 'widget') as Array<{ id: string; score: number; entity_matches?: string[] }>;
    expect(boosted).toEqual(applyVectorEntityBoost(env.dbMod.sqlite, hits, 'widget', {}) as never);
    expect(boosted[0].entity_matches).toEqual(['Widget']);
    expect(boosted[1].entity_matches).toBeUndefined();
    expect(boosted[0].score).toBeGreaterThan(boosted[1].score);
  });
});
