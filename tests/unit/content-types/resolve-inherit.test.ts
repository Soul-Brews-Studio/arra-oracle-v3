import { expect, test } from 'bun:test';
import { buildRegistry } from '@/content-types/resolve.ts';

test('a type inherits memory\'s provenance fields and marks them inherited; own fields stay own', () => {
  const { byKey, errors } = buildRegistry([]);
  expect(errors).toEqual([]);
  expect([...byKey.keys()]).toEqual(['memory', 'learning', 'retro', 'principle', 'decision']);
  const decision = byKey.get('decision')!;
  const names = decision.fields.map((f) => f.name);
  expect(names.slice(0, 3)).toEqual(['title', 'body', 'kind']); // memory first
  expect(names.slice(-3)).toEqual(['decided_by', 'status', 'replaces']);
  expect(decision.fields.find((f) => f.name === 'said_by')).toMatchObject({ kind: 'ref', to: 'person', required: true, declared_in: 'memory', inherited: true });
  expect(decision.fields.find((f) => f.name === 'decided_by')).toMatchObject({ kind: 'ref', many: true, required: true, declared_in: 'decision', inherited: false });
  expect(decision.fields.find((f) => f.name === 'status')).toMatchObject({ kind: 'term', vocabulary: 'decision-status', required: true });
  expect(decision.default_tier).toBe('resonance');
  expect(decision.from).toEqual(['ψ/memory/decisions/**']);
});

test('learning, retro and principle add no fields of their own', () => {
  const { byKey } = buildRegistry([]);
  for (const key of ['learning', 'retro', 'principle']) {
    const t = byKey.get(key)!;
    expect(t.extends).toBe('memory');
    expect(t.fields.every((f) => f.inherited)).toBe(true);
    expect(t.fields).toHaveLength(byKey.get('memory')!.fields.length);
  }
});

test('memory has the sixteen base fields; source_ref is required and unique, machine and ingested_at are auto', () => {
  const memory = buildRegistry([]).byKey.get('memory')!;
  expect(memory.fields).toHaveLength(16);
  expect(memory.fields.find((f) => f.name === 'source_ref')).toMatchObject({ required: true, index: ['unique'] });
  expect(memory.fields.filter((f) => f.auto).map((f) => f.name)).toEqual(['machine', 'ingested_by', 'ingested_at']);
  expect(memory.fields.find((f) => f.name === 'veracity')).toMatchObject({ kind: 'term', vocabulary: 'veracity' });
});

test('a type that extends another gets the whole chain, root first, and the nearest default_tier', () => {
  const { byKey, errors } = buildRegistry([{ file: '/x/content-types/big-decision.json', raw: { key: 'big-decision', extends: 'decision', fields: { impact: { kind: 'number' } } } }]);
  expect(errors).toEqual([]);
  const t = byKey.get('big-decision')!;
  expect(t.fields.map((f) => f.declared_in).filter((v, i, a) => a.indexOf(v) === i)).toEqual(['memory', 'decision', 'big-decision']);
  expect(t.default_tier).toBe('resonance');
  expect(t.origin).toBe('owner');
});
