/** Two notes say the same of two things, and only their names tell of which. */
import { afterEach, expect, test } from 'bun:test';
import { madeUpEmbedder, type MadeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

let embedder: MadeUpEmbedder | undefined;
afterEach(() => { embedder?.stop(); embedder = undefined; });
async function twoBudgets(name: string) {
  embedder = madeUpEmbedder();
  const own = ownArra(name, { embedder: embedder.url });
  own.put('notes/garden/budget.md', 'We may spend 500 baht, not more.\n');
  own.put('notes/เรือ/budget.md', 'We may spend 300 baht, not more.\n');
  await own.arra(['notes']);
  await own.arra(['remember', 'Auntie Muai may spend nothing.']);
  return own;
}

test.each([['garden', '500'], ['เรือ', '300']])('asked of %s, its note is the first', async (what, baht) => {
  const own = await twoBudgets('which-note'), { out } = await own.arra([`what may we spend ${what}`]);
  expect(/(\d00) baht/.exec(out)?.[1]).toBe(baht);
  expect(embedder!.given.filter((text) => /^title: (?!none)/.test(text)).length).toBeGreaterThan(1);
  expect(embedder!.given.filter((text) => text.includes('Auntie Muai')).every((text) => text.startsWith('title: none | '))).toBe(true);
}, 30_000);

test('a note that the search found behind ten others is the first when its name is the one asked for', async () => {
  embedder = madeUpEmbedder();
  const own = ownArra('which-of-many', { embedder: embedder.url });
  const leak = 'The roof lets water in when the wind comes from the sea';
  for (const n of Array(14).keys()) own.put(`notes/house ${n} by the river/roof.md`, `${leak}, says neighbour ${n}.\n`);
  own.put('notes/แมว/roof.md', `${leak}. Two nails are missing, and three old tiles.\n`);
  await own.arra(['notes']);
  const { out } = await own.arra(['which roof lets water in where the cat is']);
  expect(/\S*\/(?:house|แมว).*\.md/.exec(out)?.[0]).toBe('~/notes/แมว/roof.md');
}, 30_000);

test('an embedder that is slow gives the order without names, and it is still a search by meaning', async () => {
  const own = await twoBudgets('which-slow');
  embedder!.slow = 750;
  const [garden, boat] = [await own.arra(['what may we spend garden']), await own.arra(['what may we spend เรือ'])];
  const first = (out: string) => /(\d00) baht/.exec(out)?.[1];
  expect([garden.code, boat.code, first(garden.out)]).toEqual([0, 0, first(boat.out)]);
  expect(garden.out).toContain('00 baht');
  expect(garden.out + boat.out).not.toMatch(/does not answer|by (?:their )?words/);
}, 30_000);
