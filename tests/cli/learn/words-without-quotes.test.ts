// `arra learn my aunt lives in Rayong`: the whole sentence is the note. It kept the last word only, and said "Learned".
import { afterAll, beforeAll, expect, test } from 'bun:test';
import learn from '../../../cli/src/plugins/learn/index.ts';

const realFetch = globalThis.fetch, realApi = process.env.ORACLE_API;
const sent: { pattern?: string; concepts?: string[]; source?: string }[] = [];
beforeAll(() => {
  process.env.ORACLE_API = 'http://arra.test';
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ success: true, id: 'learning_made_up' });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  if (realApi === undefined) delete process.env.ORACLE_API; else process.env.ORACLE_API = realApi;
});
const tell = (...args: string[]) => learn({ source: 'cli', args });

test('every word that is not an option belongs to the note, in its order', async () => {
  const result = await tell('My', 'aunt', 'Nok', '--concepts', 'family,places', 'lives', 'in', 'Rayong', '--source', 'phone');
  expect(result.ok, JSON.stringify(result)).toBe(true);
  expect(sent.at(-1)).toEqual({ pattern: 'My aunt Nok lives in Rayong', concepts: ['family', 'places'], source: 'phone' });
  expect(result.output).toContain('"My aunt Nok lives in Rayong"');
});

test('a sentence in quotes stays as it was typed', async () => {
  await tell('ป้านกย้ายไประยอง  ที่ร้านดอกไม้');
  expect(sent.at(-1)!.pattern).toBe('ป้านกย้ายไประยอง  ที่ร้านดอกไม้');
});

test('an option that learn does not have is refused, and nothing is stored', async () => {
  const before = sent.length;
  for (const args of [['A', 'note', '--concept', 'x'], ['A note', '--source'], ['--concepts', 'a,b']]) {
    const result = await tell(...args);
    expect(result.ok, args.join(' ')).toBe(false);
    expect(result.error).toContain('Usage: ');
  }
  expect((await tell('A note', '--concept', 'x')).error).toContain('--concept');
  expect(sent.length).toBe(before);
});
