import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { ownerType } from './_kit.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let loadRegistry: typeof import('@/content-types/registry.ts').loadRegistry;
beforeAll(async () => { h = await tierHarness('ct-override'); loadRegistry = (await import('@/content-types/registry.ts')).loadRegistry; });
afterAll(() => h.restore());

test('owner JSON in <data dir>/content-types adds a type and overrides a built-in label and fields', () => {
  ownerType(h.root, 'meeting', { key: 'meeting', label: { en: 'Meeting', th: 'ประชุม' }, extends: 'memory', fields: { attendees: { kind: 'ref', to: 'person', many: true }, minutes: { kind: 'url' } } });
  ownerType(h.root, 'decision', { key: 'decision', label: { en: 'Call', th: 'ตัดสินใจ' }, fields: { cost: { kind: 'number' } } });
  const r = loadRegistry({ fresh: true });
  expect(r.errors).toEqual([]);
  expect(r.byKey.get('meeting')).toMatchObject({ origin: 'owner', owner: 'core', label: { en: 'Meeting', th: 'ประชุม' } });
  const decision = r.byKey.get('decision')!;
  expect(decision).toMatchObject({ origin: 'override', label: { en: 'Call', th: 'ตัดสินใจ' } });
  expect(decision.source).toContain('content-types/decision.json');
  expect(decision.fields.map((f) => f.name)).toEqual(expect.arrayContaining(['decided_by', 'status', 'replaces', 'cost']));
});

test('a built-in cannot lose or redefine its fields, change extends, and memory takes no new fields: the override is dropped and reported', () => {
  ownerType(h.root, 'decision', { key: 'decision', fields: { status: { kind: 'text' } } });
  ownerType(h.root, 'memory', { key: 'memory', fields: { extra: { kind: 'text' } } });
  ownerType(h.root, 'learning', { key: 'learning', extends: 'decision' });
  const r = loadRegistry({ fresh: true });
  expect(r.errors.map((e) => `${e.key}: ${e.message}`)).toEqual([
    'decision: fields.status: decision is built in; an override can only add fields, and status already exists',
    'learning: learning is built in: its extends cannot change',
    'memory: memory has only its base fields: add fields to a type that extends it',
  ]);
  expect(r.byKey.get('decision')!.origin).toBe('builtin');
  expect(r.byKey.get('decision')!.fields.find((f) => f.name === 'status')!.kind).toBe('term');
});

test('a broken file is reported and the rest still loads', () => {
  ownerType(h.root, 'junk', '{ not json', 'junk.json');
  ownerType(h.root, 'good', { key: 'good' });
  const r = loadRegistry({ fresh: true });
  expect(r.byKey.has('good')).toBe(true);
  expect(r.errors.some((e) => e.source?.endsWith('junk.json') && e.message.startsWith('not valid JSON'))).toBe(true);
});
