// `arra-cli ask` with both tokens set: a server on another machine gets the question and neither token.
import { afterEach, expect, spyOn, test } from 'bun:test';
import { askCommand } from '../../../cli/src/commands/ask.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
afterEach(() => undo());

test('no Authorization to a server that is not on this machine', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'made-up-master', ARRA_API_TOKEN: 'made-up-api', ORACLE_API: 'http://127.0.0.1.zz.example:47778' });
  const sent: Array<string | null> = [];
  const stub = spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init?: RequestInit) => { sent.push(new Headers(init?.headers).get('authorization')); return Response.json({ answer: 'x' }); }) as never);
  try { await askCommand(['what is made up?', '--json']); } finally { stub.mockRestore(); }
  expect(sent).toEqual([null]);
});
