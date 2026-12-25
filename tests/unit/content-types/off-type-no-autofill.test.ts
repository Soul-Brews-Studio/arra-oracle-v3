import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { DECISION_NOTE, ownerType } from './_kit.ts';
import { fieldsOf, indexNote, rowOf } from './_index.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
beforeAll(async () => { h = await tierHarness('ct-off'); });
afterAll(() => h.restore());

const FILE = 'ψ/memory/organisations/acme.md';
const NOTE = '---\ntype: organisation\nsaid_by: nat\nsite: https://acme.test\n---\nAcme body';
const def = { key: 'organisation', extends: 'memory', from: ['ψ/memory/organisations/**'], default_tier: 'resonance', fields: { site: { kind: 'url' } } };

test('a note under an off type\'s from glob is indexed as if the type were absent; switched back on it resolves again', async () => {
  ownerType(h.root, 'organisation', def);
  const [on] = await indexNote(h, FILE, NOTE);
  expect(rowOf(h, on)).toMatchObject({ type: 'organisation', tier: 'resonance' });
  expect(fieldsOf(h, on).map((r) => r.field)).toEqual(['site']);

  ownerType(h.root, 'organisation', { ...def, enabled: false });
  const { loadRegistry } = await import('@/content-types/registry.ts');
  loadRegistry({ fresh: true });
  const [off] = await indexNote(h, 'ψ/memory/organisations/beta.md', NOTE);
  expect(rowOf(h, off).type).toBe('learning'); // fell back like an unknown type
  expect(rowOf(h, off).tier).not.toBe('resonance'); // the type's default tier no longer applies
  expect(fieldsOf(h, off)).toEqual([]); // no own fields filled

  ownerType(h.root, 'organisation', { ...def, enabled: true });
  loadRegistry({ fresh: true });
  const [again] = await indexNote(h, 'ψ/memory/organisations/gamma.md', NOTE);
  expect(rowOf(h, again).type).toBe('organisation');
});

test('a built-in switched off through its overlay stops resolving too; the row it already has keeps its type', async () => {
  const [kept] = await indexNote(h, 'd1.md', DECISION_NOTE);
  ownerType(h.root, 'decision', { key: 'decision', enabled: false });
  const { loadRegistry } = await import('@/content-types/registry.ts');
  loadRegistry({ fresh: true });
  expect(rowOf(h, kept).type).toBe('decision'); // nothing deleted or rewritten
  const [fresh] = await indexNote(h, 'd2.md', DECISION_NOTE.replace('Use the file', 'Use a file'));
  expect(rowOf(h, fresh).type).toBe('learning');
});
