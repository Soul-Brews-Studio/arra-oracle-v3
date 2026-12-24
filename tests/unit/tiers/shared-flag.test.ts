// A tier is shared with paired oracles only when it says so (Nat 2026-12-08: "can we selective share?"). The default
// ladder shares nothing; a person creates a tier (Shared) or switches one on; Archive can never be shared.
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { validateTiers } from '@/tiers/validate.ts';
import { applyTierPatch } from '@/tiers/patch.ts';
import { DEFAULT_VIEWS } from '@/tiers/defaults.ts';

test('the default ladder shares nothing', () => {
  expect(defaultTiers().filter((t) => t.shared)).toEqual([]);
});

test('shared survives validation, is dropped when false, and archive refuses it', () => {
  const list = defaultTiers().map((t) => (t.key === 'principle' ? { ...t, shared: true } : t.key === 'learning' ? { ...t, shared: false } : t));
  const ok = validateTiers(list);
  expect(ok.ok && ok.tiers.filter((t) => t.shared).map((t) => t.key)).toEqual(['principle']);
  expect(ok.ok && 'shared' in ok.tiers.find((t) => t.key === 'learning')!).toBe(false);
  const bad = validateTiers(defaultTiers().map((t) => (t.locked ? { ...t, shared: true } : t)));
  expect(bad.ok).toBe(false);
  expect(validateTiers(defaultTiers().map((t) => ({ ...t, shared: 'yes' }))).ok).toBe(false);
});

test('the editor switches sharing per tier with a patch', () => {
  const on = applyTierPatch(defaultTiers(), DEFAULT_VIEWS, { key: 'bible', shared: true });
  expect(on.ok && on.tiers.find((t) => t.key === 'bible')!.shared).toBe(true);
  const made = applyTierPatch(defaultTiers(), DEFAULT_VIEWS, { key: 'shared', label: 'Shared', shared: true });
  expect(made.ok && made.action).toBe('created');
  expect(made.ok && made.tiers.find((t) => t.key === 'shared')!.shared).toBe(true);
  const off = applyTierPatch(made.ok ? made.tiers : [], DEFAULT_VIEWS, { key: 'shared', shared: false });
  expect(off.ok && !!off.tiers.find((t) => t.key === 'shared')!.shared).toBe(false);
});
