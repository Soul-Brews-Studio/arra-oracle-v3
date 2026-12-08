import { expect, test } from 'bun:test';
import { defaultTiers, DEFAULT_VIEWS } from '@/tiers/defaults.ts';
import { applyTierPatch, type TierPatch } from '@/tiers/patch.ts';

const run = (patch: TierPatch, tiers = defaultTiers()) => applyTierPatch(tiers, { superseded: { enabled: true } }, patch);
const ok = (patch: TierPatch, tiers = defaultTiers()) => { const r = run(patch, tiers); if (!r.ok) throw new Error(r.errors.join('; ')); return r; };
const bad = (patch: TierPatch) => { const r = run(patch); if (r.ok) throw new Error('expected errors'); return r.errors.join('\n'); };
const keys = (r: { tiers: Array<{ key: string }> }) => r.tiers.map((t) => t.key);

test('edit fields of one tier: label, color, search, fade, from, enabled', () => {
  const r = ok({ key: 'retro', label: 'Retros', color: '#000', search: 'boost', fade: 'slow', from: ['ψ/memory/retrospectives/**'], enabled: false });
  expect(r.action).toBe('patched');
  expect(r.tiers.find((t) => t.key === 'retro')).toMatchObject({ label: 'Retros', color: '#000', search: 'boost', fade: 'slow', from: ['ψ/memory/retrospectives/**'], enabled: false });
  expect(keys(r)).toEqual(defaultTiers().map((t) => t.key));
});

test('agents_only switches on one tier; a created tier is open to people unless told otherwise; archive keeps its value', () => {
  expect(ok({ key: 'learning', agents_only: false }).tiers.find((t) => t.key === 'learning')!.agents_only).toBe(false);
  expect(ok({ key: 'retro', agents_only: true }).tiers.find((t) => t.key === 'retro')!.agents_only).toBe(true);
  expect(ok({ key: 'mine', label: 'Mine' }).tiers.find((t) => t.key === 'mine')!.agents_only).toBe(false);
  expect(ok({ key: 'mine', label: 'Mine', agents_only: true }).tiers.find((t) => t.key === 'mine')!.agents_only).toBe(true);
  expect(bad({ key: 'archive', agents_only: true })).toContain('locked');
});

test('order moves a tier in the ladder and renumbers with no gaps', () => {
  const r = ok({ key: 'retro', order: 0 });
  expect(keys(r).slice(0, 3)).toEqual(['retro', 'resonance', 'principle']);
  expect(r.tiers.map((t) => t.order)).toEqual(Array.from({ length: 11 }, (_, i) => i));
  expect(keys(ok({ key: 'resonance', order: 99 })).at(-1)).toBe('resonance'); // clamped
});

test('an unknown key CREATES a tier (needs a label), above archive unless told where', () => {
  expect(bad({ key: 'mine' })).toContain('needs a label');
  const r = ok({ key: 'mine', label: 'Mine', color: '#123456', from: ['ψ/mine/**'] });
  expect(r.action).toBe('created');
  expect(keys(r).slice(-2)).toEqual(['mine', 'archive']);
  expect(r.tiers.find((t) => t.key === 'mine')).toMatchObject({ enabled: true, search: 'normal', fade: 'normal', from: ['ψ/mine/**'] });
  expect(keys(ok({ key: 'first', label: 'First', order: 0 }))[0]).toBe('first');
  expect(bad({ key: 'Bad Key', label: 'x' })).toContain('key');
});

test('remove deletes a tier, but not archive and not an unknown key', () => {
  const r = ok({ key: 'dream', remove: true });
  expect(r.action).toBe('removed');
  expect(keys(r)).not.toContain('dream');
  expect(r.tiers.map((t) => t.order)).toEqual(Array.from({ length: 10 }, (_, i) => i));
  expect(bad({ key: 'archive', remove: true })).toContain('locked');
  expect(bad({ key: 'nope', remove: true })).toContain('no tier');
});

test('archive: enabled and order only', () => {
  expect(ok({ key: 'archive', enabled: false }).tiers.find((t) => t.key === 'archive')!.enabled).toBe(false);
  expect(keys(ok({ key: 'archive', order: 0 }))[0]).toBe('archive');
  for (const change of [{ label: 'Attic' }, { search: 'normal' }, { color: '#fff' }, { fade: 'fast' }, { from: ['x/**'] }] as TierPatch[]) {
    expect(bad({ key: 'archive', ...change })).toContain('locked');
  }
});

test('superseded is a view: it takes enabled and nothing else, and no tier changes', () => {
  const r = ok({ key: 'superseded', enabled: false });
  expect(r.views).toEqual({ superseded: { enabled: false } });
  expect(r.tiers).toEqual(defaultTiers());
  expect(bad({ key: 'superseded', label: 'Old' })).toContain('only enabled');
  expect(bad({ key: 'superseded', remove: true })).toContain('only enabled');
  expect(bad({ key: 'superseded' })).toContain('needs enabled');
  expect(DEFAULT_VIEWS.superseded.enabled).toBe(true);
});

test('a patch that breaks a rule is refused whole and the input list is not touched', () => {
  const before = defaultTiers();
  const r = applyTierPatch(before, DEFAULT_VIEWS, { key: 'retro', search: 'loud' });
  expect(r.ok).toBe(false);
  expect(before).toEqual(defaultTiers());
});
