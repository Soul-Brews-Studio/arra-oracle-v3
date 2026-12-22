// Both `search` commands of arra-cli word the count of an answer the same way (#3466).
import { afterAll, expect, spyOn, test } from 'bun:test';
import { searchCommand } from '../../cli/src/commands/search.ts';
import plugin from '../../cli/src/plugins/search/index.ts';

let answer: Record<string, unknown> = {};
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json({ results: [{ id: 'n1', type: 'learning', content: 'fern' }], ...answer }) });
const before = process.env.ORACLE_API;
process.env.ORACLE_API = `http://127.0.0.1:${server.port}`;
afterAll(() => {
  server.stop(true);
  if (before === undefined) delete process.env.ORACLE_API; else process.env.ORACLE_API = before;
});

async function lines(body: Record<string, unknown>): Promise<string[]> {
  answer = body;
  const log = spyOn(console, 'log').mockImplementation(() => {});
  try {
    await searchCommand(['fern']);
    const command = String(log.mock.calls[0]?.[0]);
    const fromPlugin = (await plugin({ args: ['fern'] } as never)).output!.split('\n')[0]!;
    return [command, fromPlugin];
  } finally { log.mockRestore(); }
}

test.each([
  [{ total: 46, matched: 314 }, '46 results · 314 matching parts'],
  [{ total: 200, matched: 10000, matchedCapped: true }, '200 results · 10,000+ matching parts'],
  [{ total: 46, matched: 46 }, '46 results'],
  [{ total: 1 }, '1 result'],
  [{ total: 10000, totalCapped: true }, '10,000+ results'],
])('%o', async (body, words) => {
  expect(await lines(body)).toEqual([`Found ${words} for "fern":`, `Found ${words} for "fern":`]);
});
