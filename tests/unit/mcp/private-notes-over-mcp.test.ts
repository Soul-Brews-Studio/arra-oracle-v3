// The private-space rules at the MCP door itself: a real client on a real OracleMCPServer, as the space's own process, a
// member of another space, a paired oracle and the owner. The other tests call the handlers; these fail when the server
// stops handing the caller, the space or the arguments on.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { exists, repoRoot, toolContext } from '@tests/_support/note-writers-kit.ts';
import { longText } from '@tests/_support/space-notes-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { runtimeReturning } from '@tests/mcp/support/plugin-runtime.ts';

const restore = setEnv({ ORACLE_HTTP_URL: undefined, ORACLE_API: undefined, NEO_ARRA_API: undefined, ORACLE_TENANT_TOKEN: 'relic-test-token' });
const { OracleMCPServer } = await import('@/mcp/server.ts');

const MEMBER = { token: 't', scopes: [], clientId: 'member:ann', extra: { tenant: 'cedar', scope: 'write' } };
const PEER = { token: 't', scopes: [], clientId: 'peer:birch' };
const open: Array<() => Promise<unknown>> = [];

async function session(authInfo?: object) {
  const server = new OracleMCPServer({ installSignalHandlers: false, watchPlugins: false, unifiedRuntime: runtimeReturning('dug', { name: 'oracle_dig', implements: ['arra.dig/1'], readOnly: true }) as never,
    toolGroups: { search: true, knowledge: true, session: true, oracle: true, trace: true, standalone: true } });
  (server as any).getToolCtx = async () => toolContext();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const send = b.send.bind(b);
  b.send = (message, options) => send(message, { ...options, ...(authInfo ? { authInfo } : {}) } as never); // who the bearer verifier found
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} });
  await Promise.all([server.connect(a), client.connect(b)]);
  open.push(() => client.close());
  return async (name: string, args: Record<string, unknown> = {}) => {
    const answer = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
    return { isError: answer.isError === true, text: answer.content.map((part) => part.text).join('\n') };
  };
}
type Call = Awaited<ReturnType<typeof session>>;
let owner: Call, member: Call, peer: Call;
const files: string[] = [];

beforeAll(async () => {
  [owner, member, peer] = [await session(), await session(MEMBER), await session(PEER)];
  for (const text of ['ferndoorx opens the gate', longText('ferndoorx')]) for (const [tool, key] of [['oracle_learn', 'pattern'], ['oracle_handoff', 'content']] as const) {
    const wrote = await owner(tool, { [key]: text, tenant: 'relic' });
    expect(wrote.isError).toBe(false);
    files.push(String(JSON.parse(wrote.text).file).replace(`${repoRoot}/`, '')); // the handoff tool answers the whole path
  }
});
afterAll(async () => { for (const close of open) await close(); restore(); });

test('the files lie in the own folder of the space, and it reads them back', async () => {
  for (const file of files) {
    expect(file).toStartWith('ψ/tenants/relic/');
    expect(exists(file)).toBe(true);
    expect((await owner('oracle_read', { file, tenant: 'relic' })).text).toContain('ferndoorx');
  }
  expect((await owner('oracle_inbox', { tenant: 'relic' })).text).toContain('ferndoorx');
});

test('no other caller gets them, also one that names the space', async () => {
  const asks: Array<[string, Record<string, unknown>]> = [['oracle_inbox', { limit: 50 }], ['oracle_verify', {}], ['oracle_search', { query: 'gate', mode: 'fts' }], ...files.map((file) => ['oracle_read', { file }] as [string, Record<string, unknown>])];
  for (const [tool, args] of asks) {
    expect((await owner(tool, args)).text).not.toContain('ferndoorx');
    for (const tenant of [undefined, 'relic']) {
      expect((await member(tool, { ...args, ...(tenant ? { tenant } : {}) })).text).not.toContain('ferndoorx');
      expect((await peer(tool, { ...args, ...(tenant ? { tenant } : {}) })).text).not.toContain('ferndoorx');
    }
  }
});

test('oracle_dig with sessions: the owner only', async () => {
  for (const call of [member, peer]) {
    const refused = await call('oracle_dig', { subject: 'a', sessions: {} });
    expect([refused.isError, refused.text]).toEqual([true, expect.stringContaining('without sessions')]);
    expect((await call('oracle_dig', { subject: 'a' })).text).toContain('dug');
  }
  expect((await owner('oracle_dig', { subject: 'a', sessions: {} })).text).toContain('dug');
});
