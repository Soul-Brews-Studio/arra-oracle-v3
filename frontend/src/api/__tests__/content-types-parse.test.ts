import { afterEach, expect, test } from 'bun:test';
import { ContentTypeSaveError, contentTypesClient, parseContentTypes, parseProvenance } from '../content-types';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const answer = (body: unknown, status = 200) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch; };

const item = { key: 'decision', label: { en: 'Decision', th: 'การตัดสินใจ' }, extends: 'memory', default_tier: 'learning', from: ['decisions/'], owner: 'core', installed: true, nodes: 4,
  fields: { status: { kind: 'term', vocabulary: 'status', required: true }, who: { kind: 'ref', to: 'person', many: true, index: ['who'] } }, own: ['status', 'who'], inherited: [], file: 'types/decision.md' };

test('the list parses bare and inside { success, data }', () => {
  for (const body of [{ types: [item], errors: ['x'] }, { success: true, data: { types: [item], errors: ['x'] } }]) {
    const list = parseContentTypes(body);
    expect(list.errors).toEqual(['x']);
    expect(list.types[0].label.th).toBe('การตัดสินใจ');
    expect(list.types[0].fields.who).toEqual({ kind: 'ref', to: 'person', many: true, index: ['who'] });
    expect(list.types[0].own).toEqual(['status', 'who']);
  }
});

test('a missing piece becomes an empty one, not a crash', () => {
  const list = parseContentTypes({ types: [{ key: 'a' }] });
  expect(list.types[0]).toMatchObject({ label: { en: 'a', th: 'a' }, extends: null, from: [], fields: {}, own: [], installed: true, nodes: 0, file: null });
  expect(parseContentTypes(null)).toEqual({ types: [], errors: [] });
});

test('provenance parses nulls and the envelope', () => {
  const p = parseProvenance({ success: true, data: { id: 'd1', type: 'decision', said_at: 5, said_by: 'nat', fields: { status: 'ok' } } });
  expect(p).toMatchObject({ id: 'd1', said_at: 5, said_by: 'nat', room: null, fields: { status: 'ok' } });
});

test('PUT 400 throws the list of errors; 200 returns the saved item', async () => {
  answer({ error: 'bad', errors: ['unknown kind: blob'] }, 400);
  const failure = await contentTypesClient.save('decision', { fields: {} }).catch((e) => e);
  expect(failure).toBeInstanceOf(ContentTypeSaveError);
  expect(failure.errors).toEqual(['unknown kind: blob']);
  answer({ success: true, data: item });
  expect((await contentTypesClient.save('decision', { fields: {} })).key).toBe('decision');
});
