import { expect, test } from 'bun:test';
import { defaultTiers, DEFAULT_VIEWS, TYPE_TIER } from '@/tiers/defaults.ts';
import { loadTiers, loadViews, saveTiers, saveViews } from '@/tiers/store.ts';
import { TIERS_SETTING, VIEWS_SETTING } from '@/tiers/types.ts';

const by = () => Object.fromEntries(defaultTiers().map((t) => [t.key, t]));

test('the default ladder (SPEC changes 5-12): seven on, five off, archive locked and last', () => {
  const tiers = defaultTiers();
  expect(tiers.map((t) => t.key)).toEqual(['resonance', 'principle', 'memory', 'learning', 'retro', 'dream', 'bible', 'experience', 'religion', 'inbox', 'handoff', 'archive']);
  expect(tiers.map((t) => t.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(tiers.filter((t) => t.enabled).map((t) => t.key)).toEqual(['resonance', 'principle', 'memory', 'learning', 'retro', 'dream', 'archive']);
  expect(tiers.filter((t) => !t.enabled).map((t) => t.key)).toEqual(['bible', 'experience', 'religion', 'inbox', 'handoff']);
  expect(tiers.filter((t) => t.locked).map((t) => t.key)).toEqual(['archive']);
  expect(tiers.map((t) => t.key)).not.toContain('pattern');
});

test('each default tier has the search and fade it was given', () => {
  const t = by();
  expect([t.resonance.search, t.resonance.fade, t.resonance.from]).toEqual(['boost', 'never', ['ψ/memory/resonance/**']]);
  expect([t.principle.search, t.principle.fade, t.principle.from]).toEqual(['boost', 'never', ['ψ/memory/principles/**']]);
  expect([t.learning.search, t.retro.search]).toEqual(['normal', 'normal']);
  expect(t.dream.search).toBe('ask');
  expect([t.bible.search, t.bible.fade, t.experience.search, t.experience.fade, t.religion.search, t.religion.fade]).toEqual(['boost', 'never', 'boost', 'slow', 'boost', 'never']);
  expect([t.inbox.search, t.inbox.fade, t.inbox.from]).toEqual(['normal', 'none', ['ψ/inbox/**']]);
  expect([t.handoff.search, t.handoff.fade, t.handoff.from]).toEqual(['normal', 'fast', ['ψ/inbox/handoff/**']]);
  expect([t.archive.search, t.archive.fade]).toEqual(['hidden', 'none']);
});

test('agents_only: true for learning and dream, false for every other tier', () => {
  expect(defaultTiers().filter((t) => t.agents_only).map((t) => t.key)).toEqual(['learning', 'dream']);
  expect(defaultTiers().every((t) => typeof t.agents_only === 'boolean')).toBe(true);
});

test('the old type map: only principle and retro have a tier of their own; pattern is learning', () => {
  expect(TYPE_TIER).toEqual({ principle: 'principle', retro: 'retro' });
});

test('defaults are a fresh copy each call (an editor mutating one cannot change the next)', () => {
  defaultTiers()[0].label = 'Changed';
  defaultTiers()[0].from.push('x');
  expect(defaultTiers()[0].label).toBe('Resonance');
  expect(defaultTiers()[0].from).toEqual(['ψ/memory/resonance/**']);
});

test('loadTiers: nothing saved -> defaults; saved -> saved; invalid or unreadable -> defaults', () => {
  const store = new Map<string, string>();
  const read = (k: string) => store.get(k) ?? null;
  expect(loadTiers(read)).toEqual(defaultTiers());
  saveTiers((k, v) => store.set(k, v), defaultTiers().slice(2));
  expect(store.has(TIERS_SETTING)).toBe(true);
  store.set(TIERS_SETTING, JSON.stringify([{ key: 'only' }]));
  expect(loadTiers(read)).toEqual(defaultTiers());
  expect(loadTiers(() => { throw new Error('no settings table'); })).toEqual(defaultTiers());
});

test('views: superseded is on unless saved off; garbage reads as on', () => {
  const store = new Map<string, string>();
  const read = (k: string) => store.get(k) ?? null;
  expect(loadViews(read)).toEqual(DEFAULT_VIEWS);
  saveViews((k, v) => store.set(k, v), { superseded: { enabled: false } });
  expect(store.has(VIEWS_SETTING)).toBe(true);
  expect(loadViews(read)).toEqual({ superseded: { enabled: false } });
  store.set(VIEWS_SETTING, '{"superseded":{"enabled":"no"}}');
  expect(loadViews(read)).toEqual({ superseded: { enabled: true } });
  loadViews(read).superseded.enabled = false;
  expect(loadViews(() => null)).toEqual({ superseded: { enabled: true } });
});
