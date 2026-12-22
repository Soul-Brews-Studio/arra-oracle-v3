// The maw plugins send ORACLE_MCP_HTTP_TOKEN to a loopback base only (#3383); ARRA_API_TOKEN keeps its old reach.
import { expect, test } from 'bun:test';
import { authHeaders as mawAuth } from '@tools/maw-plugin/index.ts';
import { authHeaders as arraAuth } from '@tools/maw-plugin-arra/commands/http.ts';

for (const [name, auth] of [['maw-plugin', (e: Record<string, string>) => mawAuth(e)], ['maw-plugin-arra', (e: Record<string, string>) => arraAuth(e)]] as const) {
  test(`${name}: ORACLE_MCP_HTTP_TOKEN is not sent to a non-loopback ORACLE_API`, () => {
    expect(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: 'https://m5.ts.net' })).toEqual({});
    expect(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: 'http://evil.localhost:1' })).toEqual({});
  });
  test(`${name}: ORACLE_MCP_HTTP_TOKEN still goes to an explicit loopback ORACLE_API`, () => {
    expect(Object.values(auth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: 'http://127.0.0.1:47778' }))).toEqual(['Bearer mcp']);
  });
  test(`${name}: ARRA_API_TOKEN is unchanged for a remote base`, () => {
    expect(Object.values(auth({ ARRA_API_TOKEN: 'tok', ORACLE_API: 'https://m5.ts.net' }))).toEqual(['Bearer tok']);
  });
}

test('userinfo and look-alike hosts are not loopback', () => {
  for (const api of ['http://localhost@evil.com', 'http://localhost.evil.com', 'http://127.0.0.1.evil.com']) {
    expect(mawAuth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: api })).toEqual({});
    expect(arraAuth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: api })).toEqual({});
  }
  expect(Object.values(mawAuth({ ORACLE_MCP_HTTP_TOKEN: 'mcp', ORACLE_API: 'http://[::1]:47778' }))).toEqual(['Bearer mcp']);
});

// #3388: ARRA_API_KEY is a store-admin credential too (src/middleware/all-spaces.ts), so it goes to loopback only; ARRA_API_TOKEN keeps its reach.
for (const [name, auth] of [['maw-plugin', (e: Record<string, string>) => mawAuth(e)], ['maw-plugin-arra', (e: Record<string, string>) => arraAuth(e)]] as const) {
  test(`${name}: ARRA_API_KEY is not sent to a non-loopback ORACLE_API`, () => {
    expect(auth({ ARRA_API_KEY: 'key', ORACLE_API: 'https://m5.ts.net' })).toEqual({});
    expect(auth({ ARRA_API_KEY: 'key', ORACLE_API: 'http://localhost.evil.com:1' })).toEqual({});
  });
  test(`${name}: ARRA_API_KEY still goes to loopback, and ARRA_API_TOKEN wins`, () => {
    expect(Object.values(auth({ ARRA_API_KEY: 'key', ORACLE_API: 'http://127.0.0.1:47778' }))).toEqual(['Bearer key']);
    expect(Object.values(auth({ ARRA_API_KEY: 'key', ARRA_API_TOKEN: 'tok', ORACLE_API: 'https://m5.ts.net' }))).toEqual(['Bearer tok']);
  });
}
