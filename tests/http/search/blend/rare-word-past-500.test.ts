// oracle_search shows 500 characters of a note. The share of the question's words is counted on the whole note: a rare word
// that stands at character 900 counts (#3521). Cut first, the long note looks like a chance match of the common word.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, store } from './_fixture.ts';

const filler = Array.from({ length: 150 }, (_, i) => `pad${i}`).join(' ');
const long = `quokka ${filler} zeppelin`;
note('long', long);
for (let i = 0; i < 12; i++) note(`common-${i}`, `quokka quokka sighting ${i}`);
store.near = [['common-0', far(0.8)], ['long', far(0.6)], ...Array.from({ length: 11 }, (_, i): [string, number] => [`common-${i + 1}`, far(0.5 - i * 0.01)])];

test('the rare word stands past character 900', () => {
  expect(long.indexOf('zeppelin')).toBeGreaterThan(900);
});

test('MCP: the long note counts both words and is first, as over HTTP', async () => {
  const [byTool, byHttp] = [await mcp('quokka zeppelin'), await http('quokka zeppelin')];
  expect(ids(byTool)[0]).toBe('long');
  expect(ids(byTool)).toEqual(ids(byHttp));
  expect(byTool[0]!.score).toBeCloseTo(byHttp[0]!.score, 10);
});
