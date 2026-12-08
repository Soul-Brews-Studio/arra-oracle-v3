import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { validateTiers, validateViews } from '@/tiers/validate.ts';

const ok = (input: unknown) => { const r = validateTiers(input); if (!r.ok) throw new Error(r.errors.join('; ')); return r.tiers; };
const errors = (input: unknown) => { const r = validateTiers(input); if (r.ok) throw new Error('expected errors'); return r.errors.join('\n'); };
const mk = (key: string, extra: object = {}) => ({ ...defaultTiers()[2], key, label: key, ...extra });
const withArchive = (...rest: object[]) => [...rest, defaultTiers().find((t) => t.key === 'archive')];

test('the shipped defaults are valid and round-trip unchanged', () => {
  expect(ok(defaultTiers())).toEqual(defaultTiers());
});

test('keys must be unique and match ^[a-z0-9-]+$', () => {
  expect(errors(withArchive(mk('a'), mk('a')))).toContain('not unique');
  for (const bad of ['Upper', 'has space', 'under_score', '', 'ψ']) expect(errors(withArchive(mk(bad)))).toContain('key');
  ok(withArchive(mk('a-1-b')));
});

test('archive cannot be removed or renamed, and always comes back locked', () => {
  expect(errors([mk('a')])).toContain('"archive" is locked and cannot be removed');
  expect(errors(withArchive(mk('a')).map((t) => ((t as { key: string }).key === 'archive' ? { ...(t as object), label: 'Attic' } : t)))).toContain('cannot be renamed');
  const unlocked = withArchive(mk('a')).map((t) => ((t as { key: string }).key === 'archive' ? { ...(t as object), locked: false } : t));
  expect(ok(unlocked).find((t) => t.key === 'archive')!.locked).toBe(true);
});

test('archive search cannot leave hidden', () => {
  const loud = withArchive(mk('a')).map((t) => ((t as { key: string }).key === 'archive' ? { ...(t as object), search: 'normal' } : t));
  expect(errors(loud)).toContain('search stays "hidden"');
});

test('archive may be switched off, like any tier (every tier can be turned off)', () => {
  const off = withArchive(mk('a')).map((t) => ((t as { key: string }).key === 'archive' ? { ...(t as object), enabled: false } : t));
  expect(ok(off).find((t) => t.key === 'archive')!.enabled).toBe(false);
});

test('fields are checked: enums, booleans, from globs, list shape and size', () => {
  expect(errors(withArchive(mk('a', { search: 'loud' })))).toContain('search');
  expect(errors(withArchive(mk('a', { fade: 'sometimes' })))).toContain('fade');
  expect(errors(withArchive(mk('a', { enabled: 'yes' })))).toContain('enabled');
  expect(errors(withArchive(mk('a', { from: 'ψ/**' })))).toContain('from');
  expect(errors(withArchive(mk('a', { label: '' })))).toContain('label');
  expect(errors([])).toContain('non-empty');
  expect(errors('nope')).toContain('array');
  expect(errors(Array.from({ length: 40 }, (_, i) => mk(`t${i}`)))).toContain('at most');
});

test('order is renumbered 0..n-1 by (order, position)', () => {
  const tiers = ok(withArchive(mk('z', { order: 9 }), mk('y', { order: 3 }), mk('x', { order: 3 })).map((t, i) => (i === 3 ? { ...(t as object), order: 20 } : t)));
  expect(tiers.map((t) => `${t.key}:${t.order}`)).toEqual(['y:0', 'x:1', 'z:2', 'archive:3']);
});

test('agents_only must be a boolean; a list saved before the field existed gets the default for each key', () => {
  expect(errors(withArchive(mk('a', { agents_only: 'yes' })))).toContain('agents_only');
  expect(ok(withArchive(mk('a', { agents_only: true }))).find((t) => t.key === 'a')!.agents_only).toBe(true);
  const old = defaultTiers().map(({ agents_only: _a, ...rest }) => rest);
  expect(ok(old).filter((t) => t.agents_only).map((t) => t.key)).toEqual(['learning', 'dream']);
});

test('views: only superseded.enabled, a boolean; nothing means on', () => {
  expect(validateViews(undefined)).toEqual({ ok: true, views: { superseded: { enabled: true } } });
  expect(validateViews({ superseded: { enabled: false } })).toEqual({ ok: true, views: { superseded: { enabled: false } } });
  expect(validateViews({ superseded: { enabled: 'no' } }).ok).toBe(false);
  expect(validateViews({}).ok).toBe(false);
});
