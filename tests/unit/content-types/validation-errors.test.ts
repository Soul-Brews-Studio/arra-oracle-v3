import { expect, test } from 'bun:test';
import { buildRegistry } from '@/content-types/resolve.ts';

const load = (key: string, raw: unknown) => buildRegistry([{ file: `/d/content-types/${key}.json`, raw }]);

test('a bad key, kind or field name is reported with the file, and the type is not added', () => {
  const r = load('Bad_Key', { key: 'Bad_Key', fields: { Title: { kind: 'text' }, n: { kind: 'wat' } } });
  expect(r.byKey.has('Bad_Key')).toBe(false);
  expect(r.errors.map((e) => e.message).join('\n')).toMatch(/key: required, matches/);
  expect(r.errors.every((e) => e.source === '/d/content-types/Bad_Key.json')).toBe(true);
});

test('a ref field needs `to`; `to` and `vocabulary` belong to ref and term only', () => {
  const messages = load('t', { key: 't', fields: { a: { kind: 'ref' }, b: { kind: 'text', to: 'person' }, c: { kind: 'text', vocabulary: 'x' } } }).errors.map((e) => e.message);
  expect(messages).toContain('fields.a.to: a ref field needs "to"');
  expect(messages).toContain('fields.b.to: only a ref field has "to"');
  expect(messages).toContain('fields.c.vocabulary: only a term field has a vocabulary');
});

test('extends must name a known type', () => {
  const r = load('t', { key: 't', extends: 'ghost' });
  expect(r.byKey.has('t')).toBe(false);
  expect(r.errors[0]).toMatchObject({ key: 't', message: 'extends "ghost", which is not a known type' });
});

test('a ref to an unknown type is an error; refs to person, node and known types pass', () => {
  expect(load('t', { key: 't', fields: { r: { kind: 'ref', to: 'ghost' } } }).errors[0].message).toContain('"ghost" is not a known type');
  expect(load('t', { key: 't', fields: { a: { kind: 'ref', to: 'person' }, b: { kind: 'ref', to: 'node' }, c: { kind: 'ref', to: 'decision' } } }).errors).toEqual([]);
});

test('extends cycles are found and both types are dropped', () => {
  const r = buildRegistry([
    { file: '/d/content-types/a.json', raw: { key: 'a', extends: 'b' } },
    { file: '/d/content-types/b.json', raw: { key: 'b', extends: 'a' } },
  ]);
  expect(r.byKey.has('a') || r.byKey.has('b')).toBe(false);
  expect(r.errors.some((e) => e.message === 'extends forms a cycle')).toBe(true);
});

test('a field that an ancestor already defines is refused', () => {
  const r = load('t', { key: 't', extends: 'memory', fields: { said_by: { kind: 'text' } } });
  expect(r.byKey.has('t')).toBe(false);
  expect(r.errors[0].message).toBe('fields.said_by: already defined by a type this one extends');
});

test('the file name must be <key>.json, and unreadable JSON is an error, not a throw', () => {
  const r = buildRegistry([
    { file: '/d/content-types/other.json', raw: { key: 'mine' } },
    { file: '/d/content-types/broken.json', readError: 'not valid JSON: Unexpected token' },
  ]);
  expect(r.errors.map((e) => e.message)).toEqual(['not valid JSON: Unexpected token', 'the file name must be mine.json']);
  expect(r.types).toHaveLength(5);
});
