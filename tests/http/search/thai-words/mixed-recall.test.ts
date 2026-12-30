/** #3455: how often a Thai question with an English word finds its note, on 20 made-up notes. Raise the floors, never lower them. */
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { SURFACES, control, mcp, putAll, withoutWords, type Params } from '@tests/_support/thai-words-kit.ts';
import { MIXED_NOTES, MIXED_OTHERS, MIXED_QUESTIONS } from '@tests/unit/search/fixtures/thai-mixed-questions.ts';

putAll(Object.fromEntries([...MIXED_NOTES, ...MIXED_OTHERS]));
control.hits = [];
const strip = (id: string) => id.replace(/^(home|vaultx):/, '');
const lists: Record<string, (question: string, params: Params) => Promise<{ ids: string[] }>> = {
  'http normal': SURFACES.http, 'http named': SURFACES.space, 'http private': SURFACES.private, 'mcp normal': mcp,
  'mcp named': (q, p) => runWithTenant('home', () => mcp(q, p)), 'mcp private': (q, p) => runWithTenant('vaultx', () => mcp(q, p)),
};
/** [right note first, in the top 5] of 8 */
async function score(ask: (typeof lists)[string]) {
  const places: number[] = [];
  for (const [question, note] of MIXED_QUESTIONS) places.push((await ask(question, { mode: 'fts', limit: 5 })).ids.map(strip).indexOf(note));
  return [places.filter((place) => place === 0).length, places.filter((place) => place >= 0).length];
}

for (const [name, ask] of Object.entries(lists)) test(`${name}: mixed questions find their note`, async () => {
  const before = await withoutWords(() => score(ask));
  const after = await score(ask);
  if (process.env.SHOW_RECALL) console.info(JSON.stringify({ name, before, after }));
  expect(before).toEqual([1, 2]);
  expect(after[0]).toBeGreaterThanOrEqual(3); // notes that hold the English word come first, as before
  expect(after[1]).toBe(8);
});
