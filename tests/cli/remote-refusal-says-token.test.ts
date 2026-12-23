// A server on another machine gets no token from arra-cli, so its refusal comes with what to do (cli/src/lib/api.ts).
import { afterEach, expect, spyOn, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { sayNoTokenSent } from '../../cli/src/lib/api.ts';

const said = spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => { said.mockClear(); });
const refused = (status: number) => new Response('{}', { status });

test('401 and 403 from another machine: one line that names the token', () => {
  for (const status of [401, 403]) expect(sayNoTokenSent('https://box.zz.ts.net:47778', refused(status)).status).toBe(status);
  expect(said).toHaveBeenCalledTimes(2);
  expect(said.mock.calls[0]![0]).toContain('ORACLE_MCP_HTTP_TOKEN');
});
test('401 and 403 from this machine: the variable that is not set here; where a token went along, the server\'s sentence is enough', () => {
  const undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: '', ARRA_API_TOKEN: '', ARRA_API_KEY: '' });
  for (const status of [401, 403]) sayNoTokenSent('http://localhost:4000', refused(status));
  expect(said.mock.calls.map(([line]) => line)).toEqual([expect.stringContaining('ORACLE_MCP_HTTP_TOKEN is not set here'), expect.stringContaining('ORACLE_MCP_HTTP_TOKEN')]);
  said.mockClear();
  process.env.ORACLE_MCP_HTTP_TOKEN = 'made-up';
  sayNoTokenSent('http://localhost:4000', refused(403));
  undo();
  expect(said).not.toHaveBeenCalled();
});
test('another answer, and a caller with its own token: nothing is said', () => {
  sayNoTokenSent('http://localhost:4000', refused(200));
  sayNoTokenSent('https://box.zz.ts.net', refused(200));
  sayNoTokenSent('https://box.zz.ts.net', refused(403), { headers: { authorization: 'Bearer made-up' } });
  expect(said).not.toHaveBeenCalled();
});
