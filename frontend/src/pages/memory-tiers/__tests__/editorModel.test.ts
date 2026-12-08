import { describe, expect, test } from 'bun:test';
import type { Tier } from '../../../api/tiers';
import type { TiersPayload } from '../../../api/tiers';
import { dropRow, isDirty, moveLines, moveRow, needsResort, newRow, nudge, parseFrom, patchRow, problemOf, relabel, setEnabled, settle, slugKey, toPayload, toRows } from '../editorModel';

const tier = (key: string, order: number, over: Partial<Tier> = {}): Tier => ({ key, label: key, color: '#fff', order, enabled: true, search: 'normal', fade: 'normal', from: [], ...over });
const savedTiers = [tier('resonance', 1), tier('learning', 2), tier('bible', 3, { enabled: false }), tier('archive', 4, { locked: true, search: 'hidden' })];
const saved: TiersPayload = { tiers: savedTiers, views: { superseded: { enabled: true } }, humanMove: false };
const editable = () => toRows(savedTiers.filter((t) => !t.locked));
const locked = savedTiers.filter((t) => t.locked);
const keys = (rows: ReturnType<typeof editable>) => rows.map((r) => r.id);

describe('keys', () => {
  test('a name becomes a legal key', () => {
    expect(slugKey('Client notes')).toBe('client-notes');
    expect(slugKey('  2nd shelf!! ')).toBe('nd-shelf');
    expect(slugKey('ลูกค้า')).toBe('');
    expect(slugKey('x'.repeat(40))).toHaveLength(32);
  });
  test('typing a name into a new row names its key until the key is edited; a saved row keeps its key', () => {
    let rows = [...editable(), newRow(editable())];
    const id = rows[3].id;
    rows = relabel(rows, id, 'Client notes');
    expect(rows[3].tier.key).toBe('client-notes');
    rows = patchRow(rows, id, { key: 'clients' });
    rows = relabel(rows, id, 'Client notes 2');
    expect(rows[3].tier.key).toBe('clients');
    expect(relabel(rows, 'resonance', 'The Resonance')[0].tier.key).toBe('resonance');
  });
});

describe('reorder', () => {
  test('moveRow moves one row, and ignores moves off either end', () => {
    expect(moveRow([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveRow([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(moveRow([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveRow([1, 2, 3], 2, 3)).toEqual([1, 2, 3]);
  });
});

describe('the ladder and the off rows', () => {
  test('tiers that are off sit below the ladder, in the order they were saved', () => {
    expect(keys(editable())).toEqual(['resonance', 'learning', 'bible']);
    expect(keys(settle([...editable(), newRow(editable())]).slice(0, 3))).toEqual(['resonance', 'learning', expect.stringMatching(/^new-/)]);
  });
  test('switching one on moves it to the bottom of the ladder; switching one off drops it below', () => {
    const on = setEnabled(editable(), 'bible', true);
    expect(keys(on)).toEqual(['resonance', 'learning', 'bible']);
    expect(on[2].tier.enabled).toBe(true);
    const mid = setEnabled(on, 'resonance', false);
    expect(keys(mid)).toEqual(['learning', 'bible', 'resonance']);
    expect(setEnabled(mid, 'resonance', true).map((r) => r.id)).toEqual(['learning', 'bible', 'resonance']);
  });
  test('a nudge or a drop stays inside its own group: a row never crosses the line', () => {
    expect(keys(nudge(editable(), 'resonance', 1))).toEqual(['learning', 'resonance', 'bible']);
    expect(nudge(editable(), 'learning', 1)).toEqual(editable());
    expect(nudge(editable(), 'bible', -1)).toEqual(editable());
    expect(dropRow(editable(), 'resonance', 'bible')).toEqual(editable());
    expect(keys(dropRow(editable(), 'resonance', 'learning'))).toEqual(['learning', 'resonance', 'bible']);
  });
});

describe('what a save sends', () => {
  test('the rows in ladder order, the locked tier last, order renumbered from 1', () => {
    const rows = moveRow(editable(), 0, 1);
    expect(toPayload(rows, locked).map((t) => [t.key, t.order, t.enabled])).toEqual([['learning', 1, true], ['resonance', 2, true], ['bible', 3, false], ['archive', 4, true]]);
  });
  test('an untouched editor is not dirty, a reorder, a switch or a new row is', () => {
    expect(isDirty(editable(), locked, true, false, saved)).toBe(false);
    expect(isDirty(moveRow(editable(), 0, 1), locked, true, false, saved)).toBe(true);
    expect(isDirty(setEnabled(editable(), 'bible', true), locked, true, false, saved)).toBe(true);
    expect(isDirty(settle([...editable(), newRow(editable())]), locked, true, false, saved)).toBe(true);
    expect(isDirty(editable(), [{ ...locked[0], enabled: false }], true, false, saved)).toBe(true);
    expect(isDirty(editable(), locked, false, false, saved)).toBe(true);
  });
  test('the auto-fill box is a comma list', () => {
    expect(parseFrom(' principle, ψ/memory/resonance ,, ')).toEqual(['principle', 'ψ/memory/resonance']);
  });
});

describe('problems', () => {
  test('an empty name, a bad key and a repeated key (also against Archive) are named', () => {
    const rows = editable();
    expect(problemOf(rows, locked)).toBeNull();
    expect(problemOf(patchRow(rows, 'resonance', { label: ' ' }), locked)).toEqual({ id: 'resonance', why: 'label' });
    expect(problemOf(patchRow(rows, 'learning', { key: 'Bad Key' }), locked)).toEqual({ id: 'learning', why: 'key' });
    expect(problemOf(patchRow(rows, 'learning', { key: 'resonance' }), locked)).toEqual({ id: 'learning', why: 'dup' });
    expect(problemOf(patchRow(rows, 'learning', { key: 'archive' }), locked)).toEqual({ id: 'learning', why: 'dup' });
  });
});

describe('re-sort offer (Nat 2026-12-08)', () => {
  const after = (edit: (tiers: Tier[]) => Tier[]): TiersPayload => ({ ...saved, tiers: edit(savedTiers) });
  test('a switch or an auto-fill change asks; order, name, colour, search and fade do not', () => {
    expect(needsResort(saved, after((t) => t))).toBe(false);
    expect(needsResort(saved, after((t) => t.map((x) => (x.key === 'bible' ? { ...x, enabled: true } : x))))).toBe(true);
    expect(needsResort(saved, after((t) => t.map((x) => (x.key === 'learning' ? { ...x, from: ['ψ/memory/learnings'] } : x))))).toBe(true);
    expect(needsResort(saved, after((t) => t.map((x) => (x.key === 'learning' ? { ...x, label: 'Notes', color: '#000', search: 'boost', fade: 'slow' } : x))))).toBe(false);
    expect(needsResort(saved, after((t) => [...t].reverse().map((x, i) => ({ ...x, order: i + 1 }))))).toBe(false);
  });
  test('a new tier asks only when it has auto-fill; a deleted tier asks only when it had some', () => {
    expect(needsResort(saved, after((t) => [...t, tier('plain', 9)]))).toBe(false);
    expect(needsResort(saved, after((t) => [...t, tier('clients', 9, { from: ['ψ/clients/**'] })]))).toBe(true);
    const withFill: TiersPayload = { ...saved, tiers: savedTiers.map((x) => (x.key === 'resonance' ? { ...x, from: ['ψ/memory/resonance'] } : x)) };
    expect(needsResort(withFill, { ...withFill, tiers: withFill.tiers.filter((x) => x.key !== 'resonance') })).toBe(true);
    expect(needsResort(saved, after((t) => t.filter((x) => x.key !== 'bible')))).toBe(false);
  });
  test('preview lines read "learning → inbox 120", biggest first, with labels when the tier list has them', () => {
    expect(moveLines([{ from: 'learning', to: 'inbox', count: 120 }, { from: 'inbox', to: 'dream', count: 4000 }], { learning: 'Learning' }))
      .toEqual(['inbox → dream 4,000', 'Learning → inbox 120']);
    expect(moveLines([], {})).toEqual([]);
  });
});

describe('agents only', () => {
  test('a new tier is open to people; the switch is part of what a save sends and what makes the editor dirty', () => {
    expect(newRow(editable()).tier.agents_only).toBe(false);
    const flipped = patchRow(editable(), 'learning', { agents_only: true });
    expect(toPayload(flipped, locked).find((t) => t.key === 'learning')?.agents_only).toBe(true);
    expect(isDirty(flipped, locked, true, false, saved)).toBe(true);
  });
  test('turning it on or off does not offer a re-sort (it changes who writes, not where a note sorts)', () => {
    const after: TiersPayload = { ...saved, tiers: savedTiers.map((x) => (x.key === 'learning' ? { ...x, agents_only: true } : x)) };
    expect(needsResort(saved, after)).toBe(false);
  });
});

describe('humans moving notes (Nat 2026-12-08)', () => {
  test('the top-level switch makes the editor dirty, either way', () => {
    expect(isDirty(editable(), locked, true, false, saved)).toBe(false);
    expect(isDirty(editable(), locked, true, true, saved)).toBe(true);
    expect(isDirty(editable(), locked, true, false, { ...saved, humanMove: true })).toBe(true);
  });
});
