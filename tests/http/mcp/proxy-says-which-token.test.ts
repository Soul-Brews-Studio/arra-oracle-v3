// The stdio MCP proxy asks a server elsewhere for something that is the owner's: it sends no ORACLE_MCP_HTTP_TOKEN off this machine, and says which setting to use.
import { afterEach, expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

let undo = () => {};
let upstream: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => { undo(); upstream?.stop(true); });

async function ask(env: Record<string, string | undefined>, host = 'zz-elsewhere.localhost') {
  undo = setEnv({ ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ...env });
  let auth: string | null = null;
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { auth = req.headers.get('authorization'); return Response.json({ error: 'Admins only.' }, { status: 401 }); } });
  const answer = await proxyToolCall(`http://${host}:${upstream.port}`, 'oracle_session_get', { sessionId: 'x', id: 'x' });
  return { auth, isError: answer?.isError, text: answer?.content[0]?.text ?? '' };
}

test('refused without a token: the reason, and the setting that helps', async () => {
  const got = await ask({ ORACLE_MCP_HTTP_TOKEN: 'zz-master' });
  expect([got.auth, got.isError]).toEqual([null, true]);
  expect(got.text).toStartWith('Admins only.\n');
  expect(got.text).toContain('Set ARRA_API_TOKEN');
  expect(got.text).toContain('/mcp');
  expect(got.text).not.toContain('zz-master');
});

test('refused with a token: the server\'s own words', async () => {
  const got = await ask({ ARRA_API_TOKEN: 'zz-wrong' });
  expect(got.auth).toBe('Bearer zz-wrong');
  expect(JSON.parse(got.text)).toEqual({ error: 'Admins only.' });
});
