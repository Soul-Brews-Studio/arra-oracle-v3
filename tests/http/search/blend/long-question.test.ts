// A question can hold more words than the keyword index is asked for. Every door asks for the same number, the one constant
// QUESTION_WORDS (src/search/fts-query.ts). The HTTP door had 8 and the tool 32: two keyword lists, so two orders (#3521).
import { expect, test } from 'bun:test';
import { QUESTION_WORDS } from '@/search/fts-query.ts';
import { far, http, ids, mcp, note, space, store } from './_fixture.ts';

const LETTERS = 'bkmpqvxz';
const word = (i: number) => `trun${LETTERS[i >> 3]}${LETTERS[i & 7]}`;
const LONG = QUESTION_WORDS + 8;
const question = Array.from({ length: LONG }, (_, i) => word(i)).join(' ');
const upToTheLimit = Array.from({ length: QUESTION_WORDS }, (_, i) => `n-${i}`).sort();

// One note per word of the question, in the default space and in a named one.
space('long');
for (let i = 0; i < LONG; i++) { note(`n-${i}`, `${word(i)} written once`); note(`s-n-${i}`, `${word(i)} written once`, 'long'); }
const plain = (found: string[]) => found.map((id) => id.replace(/^s-/, '')).sort();

test('mode=fts: every door finds the notes of the first QUESTION_WORDS words, and none of a later word', async () => {
  expect(LONG).toBeLessThanOrEqual(64); // every word is another one
  for (const tenant of [undefined, 'long']) {
    expect(plain(ids(await http(question, tenant, '&mode=fts&limit=100'))), `http ${tenant}`).toEqual(upToTheLimit);
    expect(plain(ids(await mcp(question, tenant, { mode: 'fts', limit: 100 }))), `mcp ${tenant}`).toEqual(upToTheLimit);
  }
});

test('hybrid: the same words count, and both doors give the same order', async () => {
  const last = `n-${QUESTION_WORDS - 1}`, beyond = `n-${LONG - 1}`; // the last word that is asked for, and one that is not
  for (const tenant of [undefined, 'long']) {
    const mine = (id: string) => (tenant ? `s-${id}` : id);
    store.near = [[mine(beyond), far(0.6)], [mine(last), far(0.59)]];
    const [byHttp, byTool] = [await http(question, tenant), await mcp(question, tenant)];
    expect(ids(byTool)).toEqual(ids(byHttp));
    const source = (id: string) => byHttp.find((hit) => hit.id === mine(id))?.source;
    expect([source(last), source(beyond)], `${tenant}`).toEqual(['hybrid', 'vector']);
  }
});

test('the one rare word of a question stands at place 12: its note comes first through every door', async () => {
  const asked = 'in the harbour and in the boat and in the quay zanderfish';
  for (const tenant of [undefined, 'long']) {
    const mine = (id: string) => (tenant ? `s-${id}` : id);
    for (let i = 0; i < 30; i++) note(mine(`usual-${i}`), `in the harbour and the boat at the quay, day ${i}`, tenant);
    note(mine('rival'), 'mooring lines and fenders', tenant);
    note(mine('rare'), 'zanderfish, smoked over alder', tenant);
    store.near = [[mine('rival'), far(0.6)], [mine('rare'), far(0.59)]]; // the meaning list alone puts the other one first
    const [byHttp, byTool] = [await http(asked, tenant), await mcp(asked, tenant)];
    expect(byHttp[0]!.id, `http ${tenant}`).toBe(mine('rare'));
    expect(ids(byTool), `mcp ${tenant}`).toEqual(ids(byHttp));
  }
});
