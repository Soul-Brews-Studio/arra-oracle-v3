import { beforeEach, expect, spyOn, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { resetTierWarnings, resolveTier } from '@/tiers/resolve.ts';
import { matchesGlob } from '@/tiers/glob.ts';
import type { Tier } from '@/tiers/types.ts';

const tiers = defaultTiers();
const on = (...keys: string[]) => tiers.map((t) => (keys.includes(t.key) ? { ...t, enabled: true } : t));
const at = (o: Partial<Parameters<typeof resolveTier>[0]> = {}, overrides = {}, list: Tier[] = tiers) =>
  resolveTier({ sourceFile: 'ψ/memory/learnings/x.md', type: 'learning', ...o }, list, overrides);

beforeEach(() => resetTierWarnings());

test('step 0: an override beats frontmatter, folder and type', () => {
  expect(at({ frontmatterTier: 'retro', type: 'principle', sourceFile: 'ψ/writing/dreams/a.md' }, { 'ψ/writing/dreams/a.md': 'archive' })).toBe('archive');
});

test('step 1: frontmatter beats folder rule and type, when the key is in the list', () => {
  expect(at({ frontmatterTier: 'retro', type: 'principle', sourceFile: 'ψ/writing/dreams/a.md' })).toBe('retro');
});

test('step 2: a folder rule beats the type map', () => {
  expect(at({ sourceFile: 'ψ/writing/dreams/a.md', type: 'principle' })).toBe('dream');
  expect(at({ sourceFile: 'github.com/o/r/ψ/memory/dreams/deep/a.md' })).toBe('dream');
  expect(at({ sourceFile: 'ψ/memory/resonance/oracle_1.md', type: 'principle' })).toBe('resonance');
  expect(at({ sourceFile: 'ψ/memory/principles/rule.md', type: 'learning' })).toBe('principle');
});

test('step 3: type principle -> principle (outside the resonance folder), retro -> retro; pattern and the rest are learning', () => {
  expect(at({ type: 'principle' })).toBe('principle');
  expect(at({ type: 'retro' })).toBe('retro');
  for (const type of ['pattern', 'learning', 'distillation', 'security-corpus', 'whatever']) expect(at({ type })).toBe('learning');
});

test('an unknown frontmatter key lands in learning and warns once per key', () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  expect(at({ frontmatterTier: 'nowhere', type: 'principle' })).toBe('learning');
  expect(at({ frontmatterTier: 'nowhere', sourceFile: 'ψ/other.md' })).toBe('learning');
  expect(at({ frontmatterTier: 'elsewhere' })).toBe('learning');
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});

test('OFF tiers are never auto-filled: folder rules and the type map skip them', () => {
  expect(at({ sourceFile: 'ψ/inbox/a.md' })).toBe('learning');          // inbox is off
  expect(at({ sourceFile: 'ψ/inbox/handoff/a.md' })).toBe('learning');  // handoff is off
  expect(at({ sourceFile: 'ψ/inbox/a.md' }, {}, on('inbox'))).toBe('inbox');
  const noPrinciple = tiers.map((t) => (t.key === 'principle' ? { ...t, enabled: false } : t));
  expect(at({ type: 'principle' }, {}, noPrinciple)).toBe('learning');
});

test('but a note that NAMES an off tier lands there: frontmatter and override still win', () => {
  expect(at({ frontmatterTier: 'bible' })).toBe('bible');
  expect(at({}, { 'ψ/memory/learnings/x.md': 'religion' })).toBe('religion');
});

test('when handoff is on, its more specific folder rule wins over inbox', () => {
  const both = on('inbox', 'handoff');
  expect(at({ sourceFile: 'ψ/inbox/handoff/a.md' }, {}, both)).toBe('handoff');
  expect(at({ sourceFile: 'ψ/inbox/a.md' }, {}, both)).toBe('inbox');
  // even if the ladder lists inbox first
  const swapped = both.map((t) => (t.key === 'inbox' ? { ...t, order: 0 } : t));
  expect(at({ sourceFile: 'ψ/inbox/handoff/a.md' }, {}, swapped)).toBe('handoff');
});

test('a tier that was deleted from the list stops catching notes', () => {
  const none = tiers.filter((t) => t.key !== 'principle' && t.key !== 'resonance');
  expect(at({ type: 'principle' }, {}, none)).toBe('learning');
  expect(at({ sourceFile: 'ψ/memory/resonance/a.md' }, { 'ψ/memory/resonance/a.md': 'resonance' }, none)).toBe('learning');
});

test('equal-specificity rules fall back to ladder order', () => {
  const list: Tier[] = [{ ...tiers[2], from: ['ψ/memory/**'], order: 1 }, { ...tiers[3], from: ['ψ/memory/**'], order: 0 }, tiers[10]];
  expect(at({}, {}, list)).toBe('retro');
});

test('globs: ** crosses folders, * stays in one, matches from any path segment, escapes dots', () => {
  expect(matchesGlob('ψ/inbox/handoff/a.md', 'ψ/inbox/**')).toBe(true);
  expect(matchesGlob('proj/ψ/inbox/a.md', 'ψ/inbox/**')).toBe(true);
  expect(matchesGlob('xψ/inbox/a.md', 'ψ/inbox/**')).toBe(false);
  expect(matchesGlob('ψ/inbox/deep/a.md', 'ψ/inbox/*')).toBe(false);
  expect(matchesGlob('ψ/inbox/a.md', 'ψ/inbox/*')).toBe(true);
  expect(matchesGlob('ψ/notes/aXmd', 'ψ/notes/a.md')).toBe(false);
});

test('a mined copy under ψ/learn/ never takes a folder rule: another oracle\'s resonance or dream stays learning', () => {
  const tiers = defaultTiers();
  const mirrored = [
    'github.com/x/mawui-oracle/ψ/learn/o/maw-mycelium/origin/agents/m5/ψ/memory/resonance/awaken.md',
    'ψ/learn/o/r/origin/ψ/writing/dreams/2026-05-15_dream.md',
  ];
  for (const sourceFile of mirrored) expect(resolveTier({ sourceFile, type: 'learning' }, tiers)).toBe('learning');
  // the oracle's own folders still match
  expect(resolveTier({ sourceFile: 'ψ/memory/resonance/me.md', type: 'learning' }, tiers)).toBe('resonance');
  // a mirrored note that names its tier keeps it (step 1 beats the guard)
  expect(resolveTier({ sourceFile: mirrored[0], type: 'learning', frontmatterTier: 'dream' }, tiers)).toBe('dream');
});
