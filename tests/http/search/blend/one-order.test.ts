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
