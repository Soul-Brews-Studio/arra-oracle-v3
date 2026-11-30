import { expect, test } from 'bun:test';
import { entityKey, entityLinksForDocument } from '../../src/search/entity-ranking.ts';
import { entityCollectionName, entityDocumentsFor, extractEntities } from '../../src/vector/entities.ts';

test('extractEntities combines concept metadata with write-time text entities', () => {
  const entities = extractEntities('Arra Oracle indexes Cloudflare Workers and mem0-style entity links.', '["LanceDB","Cloudflare Workers"]');
  expect(entities).toContain('LanceDB');
  expect(entities).toContain('Cloudflare Workers');
  expect(entities).toContain('Arra Oracle');
  expect(entities).toContain('mem0-style');
});

test('entityDocumentsFor writes a parallel vector payload without graph edges', () => {
  const docs = entityDocumentsFor({
    id: 'doc-1',
    document: 'Arra Oracle recalls Nat projects.',
    metadata: { concepts: 'Oracle,Nat', tenant_id: 'team-a' },
  });

  expect(entityCollectionName('oracle_knowledge')).toBe('oracle_knowledge_entities');
  expect(docs[0]).toMatchObject({
    id: 'doc-1:entity:oracle',
    document: 'Oracle',
    metadata: { source_doc_id: 'doc-1', tenant_id: 'team-a', type: 'entity' },
  });
});

test('entityLinksForDocument creates deterministic document-entity link rows', () => {
  const links = entityLinksForDocument({
    documentId: 'doc-1',
    tenantId: 'team-a',
    content: 'Arra Oracle links Cloudflare Workers for ranking only.',
    concepts: ['Cloudflare Workers'],
    now: 123,
  });

  expect(entityKey('Cloudflare Workers')).toBe('cloudflare-workers');
  expect(links).toContainEqual(expect.objectContaining({
    id: 'team-a:doc-1:cloudflare-workers',
    documentId: 'doc-1',
    tenantId: 'team-a',
    entity: 'Cloudflare Workers',
    entityKey: 'cloudflare-workers',
    createdAt: 123,
  }));
});

test('entityDocumentsFor skips empty-key (symbol-only) entities, mirroring the SQL side (tt3p 00537ff6)', () => {
  const docs = entityDocumentsFor({
    id: 'learning_sym_1',
    document: 'no matchable text entities here.',
    metadata: { concepts: '["🍕🍔","🚗🚕"]', tenant_id: 'default' },
  });
  expect(docs.filter((d) => d.id.startsWith('learning_sym_1:entity:'))).toHaveLength(0);
  expect(docs.map((d) => d.id)).not.toContain('learning_sym_1:entity:entity');
  const links = entityLinksForDocument({
    documentId: 'learning_sym_1', tenantId: 'default',
    content: 'no matchable text entities here.', concepts: ['🍕🍔', '🚗🚕'], now: 1,
  });
  expect(links).toHaveLength(0);
});

test('entityDocumentsFor keeps distinct Thai entities distinct and dedupes case variants', () => {
  const docs = entityDocumentsFor({
    id: 'd1',
    document: 'x',
    metadata: { concepts: '["ครัวกลาง","เศษเนื้อ","Candidate","candidate"]', tenant_id: 'default' },
  });
  const ids = docs.map((d) => d.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain(`d1:entity:${entityKey('ครัวกลาง')}`);
  expect(ids).toContain(`d1:entity:${entityKey('เศษเนื้อ')}`);
  expect(ids.filter((i) => i.endsWith(':candidate'))).toHaveLength(1);
});

