// The maw plugins' authHeaders send the master token as Bearer: ARRA_API_TOKEN, else ARRA_API_KEY, else ORACLE_MCP_HTTP_TOKEN (#3383),
// so they pass the store-admin gate on a server that sets only ORACLE_MCP_HTTP_TOKEN.
import { expect, test } from 'bun:test';
import { authHeaders as mawAuth } from '@tools/maw-plugin/index.ts';
import { authHeaders as arraAuth } from '@tools/maw-plugin-arra/commands/http.ts';

for (const [name, auth] of [['maw-plugin', (e: Record<string, string>, owner = false) => mawAuth(e, owner)], ['maw-plugin-arra', (e: Record<string, string>, owner = false) => arraAuth(e, owner)]] as const) {
  test(`${name}: ORACLE_MCP_HTTP_TOKEN alone is the Bearer`, () => {
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: ' mcp ' }))).toEqual(['Bearer mcp']);
  });
  test(`${name}: ARRA_API_TOKEN goes first, then ARRA_API_KEY; both set, neither opens the other's door and the master token goes`, () => {
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ARRA_API_TOKEN: 'tok' }))).toEqual(['Bearer tok']);
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ARRA_API_KEY: 'key', ARRA_API_TOKEN: 'tok' }))).toEqual(['Bearer mcp']);
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ARRA_API_KEY: 'key' }))).toEqual(['Bearer key']);
  });
  test(`${name}: where the server asks for its owner ORACLE_MCP_HTTP_TOKEN goes first, to this machine only`, () => {
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ARRA_API_KEY: 'key', ARRA_API_TOKEN: 'tok' }, true))).toEqual(['Bearer mcp']);
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ARRA_API_TOKEN: 'tok', ORACLE_API: 'http://zz.example.test' }, true))).toEqual(['Bearer tok']);
  });
  test(`${name}: nothing set sends nothing`, () => {
    expect(auth({})).toEqual({});
  });
}
