/**
 * #3436: how often a Thai question finds the note that answers it, on 43 made-up notes, 18 questions and every surface,
 * with the words and without. Raise the floors, never lower them.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, hub, put, putAll, withoutWords } from '@tests/_support/thai-words-kit.ts';
import { THAI_RECALL_NOTES } from '../../../unit/search/fixtures/thai-recall-notes.ts';
import { THAI_RECALL_QUESTIONS } from '../../../unit/search/fixtures/thai-recall-questions.ts';

control.hits = [];
const strip = (id: string) => id.replace(/^(home:|hub:demo:)/, '');
const lists: Record<string, (question: string) => Promise<string[]>> = {
  ...Object.fromEntries(Object.entries(SURFACES).map(([name, ask]) => [name, async (q: string) => (await ask(q, { mode: 'fts', limit: 50 })).ids])),
  'hub self': async (q) => ((await hub(`self:${q}`, 50)).self ?? []).map((hit) => hit.id),
  'hub shared': async (q) => ((await hub(`shared:${q}`, 50))['hub:demo'] ?? []).map((hit) => hit.id),
};
async function score(list: (question: string) => Promise<string[]>) {
  const places = [];
  // all spaces holds each note more than once: its place counts notes, not copies
  for (const [question, answer] of THAI_RECALL_QUESTIONS) places.push([...new Set((await list(question)).map(strip))].indexOf(answer) + 1);
  const within = (n: number) => places.filter((place) => place >= 1 && place <= n).length;
  return [within(1), within(3), within(50)];
}

test('Thai questions find the note that answers them, on every surface', async () => {
  putAll(Object.fromEntries(THAI_RECALL_NOTES));
  const rows: Record<string, { before: number[]; after: number[] }> = {};
  for (const [name, list] of Object.entries(lists).slice(0, 6)) rows[name] = { before: await withoutWords(() => score(list)), after: await score(list) };
  for (const [id, text] of THAI_RECALL_NOTES) put(`hub:demo:${id}`, { text, origin: 'hub:demo' });
  rows['hub shared'] = { before: await withoutWords(() => score(lists['hub shared'])), after: await score(lists['hub shared']) };
  if (process.env.SHOW_RECALL) console.info(JSON.stringify(rows));
  for (const [name, { before, after }] of Object.entries(rows)) {
    expect([name, ...before]).toEqual([name, 0, 0, 0]); // no question repeats a note's sentence
    [17, 18, 18].forEach((floor, i) => expect(after[i]).toBeGreaterThanOrEqual(floor));
  }
});
