// The page of one tier as a person reads it: words instead of Markdown on every note, the number of notes (not of their
// parts) in the title line, and a tab row without a row of zeros.
import { mount } from '../../__tests__/trouble-kit';
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import type { Tier, TierCounts, TierDoc, TiersClient } from '../../../api/tiers';
import { TierDocCard } from '../TierDocCard';
import { TierTabs } from '../TierTabs';
import { TierView } from '../TierView';
import { readDocs } from '../useTierDocs';

const tier = (key: string, label: string, extra: Partial<Tier> = {}): Tier => ({ key, label, color: '#3b6fb6', order: 1, enabled: true, search: 'normal', fade: 'normal', from: [], ...extra });
const TIERS = [tier('learning', 'Learning', { agents_only: true }), tier('memory', 'Memory', { order: 2 }), tier('retro', 'Retro', { order: 3, from: ['ψ/retro/**'] }), tier('archive', 'Archive', { order: 9, locked: true })];
const COUNTS: TierCounts = { counts: { learning: 54, retro: 1 }, superseded: 38 };
const NOTE: TierDoc = {
  id: 'made-up-1', tier: 'learning', chunks: 3, created_at: '2026-12-21T09:00:00Z',
  source_file: 'github.com/made-up/pond-oracle/ψ/memory/learnings/2026-12-21_fish-pond-levels.md',
  title: '2026-12-21_fish-pond-levels - Levels: | Pond | Level |', preview: '|---|---| | **North** | `low` | | South | high |',
};
const page = (view: string, answer: { docs: TierDoc[]; total: number } | Error) => {
  const client = { docs: async () => { if (answer instanceof Error) throw answer; return answer; } } as unknown as TiersClient;
  return mount(createElement(TierView, { client, tiers: TIERS, counts: COUNTS, view, humanMove: false }), `/memory?tier=${view}`);
};

test('a note is its title, its text and where it is from, on every tab', async () => {
  const noop = () => {};
  for (const view of ['learning', 'archive', 'superseded']) {
    const row = await mount(createElement('ul', null, createElement(TierDocCard, { doc: NOTE, tiers: TIERS, view, busy: false, canMove: false, onMove: noop, onEdit: noop, onDelete: noop, onRestore: noop })), '/memory');
    const text = row.text();
    expect(text).toContain('Fish pond levels');
    expect(text).toContain('Dec 21, 2026 · pond-oracle · 3 parts');
    if (view === 'learning') expect(text).toContain('Levels: North · low · South · high');
    expect(text).not.toContain('fish-pond-levels');
    for (const mark of ['|', '**', '`', '---', '2026-12-21', 'github.com']) expect(text).not.toContain(mark);
    await row.unmount();
  }
});

test('the title line counts notes; the parts the tab counts stand beside them', async () => {
  const learning = await page('learning', { docs: [NOTE], total: 22 });
  expect(learning.text()).toContain('22 notes · split into 54 parts · Written by agents · let people write here');
  await learning.unmount();
  const retro = await page('retro', { docs: [{ ...NOTE, tier: 'retro', chunks: 1 }], total: 1 });
  expect(retro.text()).toContain('1 note · Fills from ψ/retro/**');
  expect(retro.text()).not.toContain('tier: line');
  await retro.unmount();
});

test('a list that is not read yet, or could not be read, has no number: "0 notes" would be a wrong answer', async () => {
  const waiting = await mount(createElement(TierView, { client: { docs: () => new Promise(() => {}) } as unknown as TiersClient, tiers: TIERS, counts: COUNTS, view: 'learning', humanMove: false }), '/memory');
  expect(waiting.text()).not.toMatch(/\d+ notes?|\d+ parts?/);
  await waiting.unmount();
  const refused = await page('learning', new Error('made-up trouble'));
  expect(refused.text()).toContain('made-up trouble');
  expect(refused.text()).not.toMatch(/\d+ notes?|\d+ parts?/);
  await refused.unmount();
});

test('words that are no file name are asked for again as one, and only then', async () => {
  const asked: string[] = [];
  const client = { docs: async (_: string, query: { q: string }) => { asked.push(query.q); const hit = '2026-12-21_fish-pond-levels'.includes(query.q.toLowerCase()); return { docs: hit ? [NOTE] : [], total: hit ? 1 : 0 }; } } as unknown as TiersClient;
  expect((await readDocs(client, 'learning', { q: 'Fish  pond ' })).total).toBe(1);
  expect((await readDocs(client, 'learning', { q: 'levels' })).total).toBe(1);
  expect((await readDocs(client, 'learning', { q: 'iron kettle' })).total).toBe(0);
  expect(asked).toEqual(['Fish  pond ', 'Fish-pond', 'levels', 'iron kettle', 'iron-kettle', 'iron_kettle']);
});

test('a tab shows a number only when its tier has notes', async () => {
  const tabs = await mount(createElement(TierTabs, { tiers: TIERS, counts: COUNTS, active: 'learning', supersededOn: true }), '/memory?tier=learning');
  expect(tabs.text()).toBe('Learning54MemoryRetro1Superseded38ArchiveEdit tiers');
  await tabs.unmount();
});
