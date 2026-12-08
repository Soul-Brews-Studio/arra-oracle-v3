import { describe, expect, test } from 'bun:test';
import type { Tier, TierDoc } from '../../../api/tiers';
import { afterMove, countOf, dayOf, isOff, isWritable, newNoteTarget, mainTabs, mergeDocs, moveTargets, quietTabs, resolveTier, restoreTarget, effectiveSort, sortOptions, tierHref } from '../tiersModel';

const tier = (key: string, order: number, over: Partial<Tier> = {}): Tier => ({ key, label: key.toUpperCase(), color: '#fff', order, enabled: true, search: 'normal', fade: 'normal', from: [], ...over });
// The defaults (Nat 2026-12-08): five on, Archive locked, Bible / Experience / Religion shipped off.
const ladder = [
  tier('learning', 2, { label: 'Learning' }), tier('religion', 9, { enabled: false }), tier('resonance', 1), tier('retro', 3),
  tier('bible', 7, { enabled: false }), tier('dream', 4), tier('experience', 8, { enabled: false }),
  tier('archive', 5, { locked: true, search: 'hidden' }),
];
const doc = (source_file: string, created_at: TierDoc['created_at'], title = source_file): TierDoc => ({ id: source_file, source_file, title, preview: '', chunks: 1, created_at, tier: 'learning' });

describe('tabs', () => {
  test('the main tabs are the tiers that are on and not locked, in ladder order (off ones leave the row)', () => {
    expect(mainTabs(ladder).map((t) => t.key)).toEqual(['resonance', 'learning', 'retro', 'dream']);
  });
  test('Archive is a quiet tab; switched off it leaves too', () => {
    expect(quietTabs(ladder).map((t) => t.key)).toEqual(['archive']);
    expect(quietTabs(ladder.map((t) => (t.key === 'archive' ? { ...t, enabled: false } : t)))).toEqual([]);
  });
  test('?tier= picks any tier in the list (an off one opens to say it is off), Superseded always; an unknown key falls to learning', () => {
    expect(resolveTier('retro', ladder)).toBe('retro');
    expect(resolveTier('superseded', ladder)).toBe('superseded');
    expect(resolveTier('archive', ladder)).toBe('archive');
    expect(resolveTier('archive', ladder.map((t) => (t.key === 'archive' ? { ...t, enabled: false } : t)))).toBe('archive');
    expect(resolveTier('bible', ladder)).toBe('bible');
    expect(isOff('bible', ladder)).toBe(true);
    expect(isOff('retro', ladder)).toBe(false);
    expect(isOff('archive', ladder.map((t) => (t.key === 'archive' ? { ...t, enabled: false } : t)))).toBe(false);
    expect(isOff('nope', ladder)).toBe(false);
    expect(resolveTier('nope', ladder)).toBe('learning');
    expect(resolveTier('nope', ladder)).toBe('learning');
    expect(resolveTier(null, ladder)).toBe('learning');
  });
  test('without a learning tier the first tab opens', () => {
    expect(resolveTier(null, ladder.filter((t) => t.key !== 'learning'))).toBe('resonance');
  });
  test('links and counts', () => {
    expect(tierHref('client-notes')).toBe('/memory?tier=client-notes');
    expect(countOf('resonance', { counts: { resonance: 7938 }, superseded: 4 })).toBe(7938);
    expect(countOf('retro', { counts: {}, superseded: 4 })).toBe(0);
    expect(countOf('superseded', { counts: {}, superseded: 4 })).toBe(4);
    expect(countOf('resonance', null)).toBeNull();
  });
});

describe('moving', () => {
  test('the menu lists the tiers that are on and Archive (even with its tab off), and marks the one the note is on', () => {
    const targets = moveTargets(ladder, 'learning');
    expect(targets.map((t) => t.tier.key)).toEqual(['resonance', 'learning', 'retro', 'dream', 'archive']);
    expect(moveTargets(ladder.map((t) => (t.key === 'archive' ? { ...t, enabled: false } : t)), 'learning').map((t) => t.tier.key)).toContain('archive');
    expect(targets.filter((t) => t.here).map((t) => t.tier.key)).toEqual(['learning']);
  });
  test('a moved card leaves the list of the tier it left', () => {
    const list = [doc('a.md', 1), doc('b.md', 2)];
    expect(afterMove(list, 'a.md', 'resonance', 'learning').map((d) => d.source_file)).toEqual(['b.md']);
  });
  test('in Superseded a moved card stays and only its tier changes', () => {
    const list = [doc('a.md', 1)];
    expect(afterMove(list, 'a.md', 'resonance', 'superseded')[0].tier).toBe('resonance');
  });
});

describe('agents-only tiers (Nat 2026-12-08)', () => {
  const tiers = [tier('resonance', 1), tier('learning', 2, { agents_only: true }), tier('retro', 3), tier('dream', 4, { agents_only: true }), tier('bible', 5, { enabled: false }), tier('archive', 6, { locked: true })];
  test('people may write on a tier that is on, not locked and not agents-only', () => {
    expect(tiers.filter(isWritable).map((t) => t.key)).toEqual(['resonance', 'retro']);
    expect(isWritable(tier('x', 1))).toBe(true);
    expect(isWritable(tier('x', 1, { agents_only: false }))).toBe(true);
  });
  test('New note opens on this tab if people may write there, else the first tier where they may, else nowhere', () => {
    expect(newNoteTarget(tiers, 'retro')).toBe('retro');
    expect(newNoteTarget(tiers, 'learning')).toBe('resonance');
    expect(newNoteTarget(tiers, 'archive')).toBe('resonance');
    expect(newNoteTarget(tiers, 'superseded')).toBe('resonance');
    expect(newNoteTarget(tiers.filter((t) => !isWritable(t)), 'learning')).toBeNull();
  });
});

describe('restore', () => {
  test('Restore goes back to the tier the note came from while that tier is on, else to Learning', () => {
    const archived = (previous_tier?: string | null): TierDoc => ({ ...doc('a.md', 1), tier: 'archive', previous_tier });
    expect(restoreTarget(archived('retro'), ladder)).toBe('retro');
    expect(restoreTarget(archived('bible'), ladder)).toBe('learning');
    expect(restoreTarget(archived('gone'), ladder)).toBe('learning');
    expect(restoreTarget(archived('archive'), ladder)).toBe('learning');
    expect(restoreTarget(archived(null), ladder)).toBe('learning');
    expect(restoreTarget(archived(), ladder)).toBe('learning');
  });
});

describe('cards', () => {
  test('relevance is offered only while a search is typed, and means newest without one; the server sorts', () => {
    expect(sortOptions(false)).toEqual(['newest', 'oldest', 'title']);
    expect(sortOptions(true)).toEqual(['newest', 'oldest', 'title', 'relevance']);
    expect(effectiveSort('relevance', false)).toBe('newest');
    expect(effectiveSort('relevance', true)).toBe('relevance');
    expect(effectiveSort('title', false)).toBe('title');
  });
  test('dayOf prints a UTC day, and nothing when the date is missing', () => {
    expect(dayOf('2026-12-08T10:00:00Z')).toBe('2026-12-08');
    expect(dayOf(1_796_688_000)).toBe('2026-12-08');
    expect(dayOf(null)).toBe('');
  });
  test('"show more" never lists the same file twice', () => {
    expect(mergeDocs([doc('a.md', 1)], [doc('a.md', 1), doc('b.md', 2)]).map((d) => d.source_file)).toEqual(['a.md', 'b.md']);
  });
});
