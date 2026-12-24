// One blend for both doors (#3521): the same question gives the same notes in the same order over HTTP, through the
// oracle_search tool, and in a named space that holds the same notes.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, store } from './_fixture.ts';

const notes: Array<[id: string, text: string, similarity: number | null]> = [
  ['both', 'walnut shelf joinery with dovetail corners', 0.55],
  ['keyword-strong', 'walnut walnut shelf shelf dovetail dovetail', null],
  ['meaning-first', 'how to join two boards at a right angle', 0.9],
  ['meaning-second', 'cabinet corners that hold without glue', 0.72],
  ['keyword-weak', 'a shelf for the hallway', 0.41],
  ['one-word', 'dovetail saw sharpening', 0.6],
  ['meaning-far', 'paint for outdoor furniture', 0.45],
  ['unrelated', 'tide table for the harbour', null],
];
space('shelf');
for (const [id, text] of notes) { note(id, text); note(`s-${id}`, text, 'shelf'); }
const near = notes.filter(([, , similarity]) => similarity !== null).sort((a, b) => b[2]! - a[2]!);
store.near = near.flatMap(([id, , similarity]): Array<[string, number]> => [[id, far(similarity!)], [`s-${id}`, far(similarity!)]]);
const question = 'walnut shelf dovetail';

test('HTTP, MCP and a named space: the same ids in the same order, with the same scores', async () => {
  const [byHttp, byTool, inSpace, toolInSpace] = [await http(question), await mcp(question), await http(question, 'shelf'), await mcp(question, 'shelf')];
  expect(ids(byHttp).length).toBe(7);
  expect(ids(byTool)).toEqual(ids(byHttp));
  expect(ids(inSpace).map((id) => id.replace(/^s-/, ''))).toEqual(ids(byHttp));
  expect(ids(toolInSpace)).toEqual(ids(inSpace));
  for (const other of [byTool, inSpace, toolInSpace]) other.forEach((hit, i) => expect(hit.score).toBeCloseTo(byHttp[i]!.score, 6));
});

test('mode=fts and mode=vector: each door keeps the order of the one list, with the same scores', async () => {
  for (const mode of ['fts', 'vector']) {
    const [byHttp, byTool, inSpace] = [await http(question, undefined, `&mode=${mode}`), await mcp(question, undefined, { mode }), await http(question, 'shelf', `&mode=${mode}`)];
    expect(ids(byHttp).length).toBeGreaterThan(3);
    expect(ids(byTool)).toEqual(ids(byHttp));
    expect(ids(inSpace).map((id) => id.replace(/^s-/, ''))).toEqual(ids(byHttp));
    for (const other of [byTool, inSpace]) other.forEach((hit, i) => expect(hit.score).toBeCloseTo(byHttp[i]!.score, 6));
    const scores = byHttp.map((hit) => hit.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  }
  expect(ids(await http(question, undefined, '&mode=vector'))).toEqual(near.map(([id]) => id));
});

test('a space with more notes than a page: both doors blend lists of the same length', async () => {
  // 70 notes hold the word. The meaning list is the keyword list backwards, so the notes it puts first stand past keyword
  // place 40: a door that fetched a shorter keyword list for a named space gave them no keyword part, and another order.
  space('deep-shelf');
  for (let i = 0; i < 70; i++) note(`d-${i}`, `${'barnacle '.repeat(1 + (i % 7))}scraping log ${i} ${'pad '.repeat(i)}`, 'deep-shelf');
  const byKeyword = ids(await http('barnacle', 'deep-shelf', '&mode=fts&limit=100'));
  expect(byKeyword.length).toBe(70);
  store.near = [...byKeyword].reverse().map((id, i): [string, number] => [id, far(0.9 - i * 0.005)]);
  const [byHttp, byTool] = [await http('barnacle', 'deep-shelf'), await mcp('barnacle', 'deep-shelf')];
  expect(ids(byHttp)).toEqual(ids(byTool));
  expect(byHttp[0]!.id).toBe(byKeyword[69]!);
  byHttp.forEach((hit, i) => { expect(hit.source).toBe('hybrid'); expect(hit.score).toBeCloseTo(byTool[i]!.score, 6); });
});
