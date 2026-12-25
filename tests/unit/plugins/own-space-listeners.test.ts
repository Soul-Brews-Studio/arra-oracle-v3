// The rule of own-space-fetch.test.ts for a plugin's event listener, and for every name this machine has.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import os from 'node:os';
import { runWithTenant } from '@/middleware/tenant.ts';
import { isOwnServer } from '@/plugins/own-space-fetch.ts';
import { createHostEvents, dropPluginSubscriptions, emitCoreEvent } from '@/plugins/sdk/events.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const sent: string[] = [], real = globalThis.fetch;
let undo = () => {};
beforeAll(() => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ORACLE_PORT: '45991' });
  globalThis.fetch = (async (input: unknown) => { sent.push(String(input)); return new Response('ok'); }) as unknown as typeof fetch;
});
afterAll(() => { globalThis.fetch = real; undo(); });

test('a listener that hears of a private note and calls back without a space is refused; for an open note it is not', async () => {
  const heard: unknown[] = [];
  createHostEvents('echo').on('core:document-learned', async (payload) => { heard.push(payload); await fetch('http://127.0.0.1:45991/api/learn', { method: 'POST' }); });
  try {
    await runWithTenant('relic', () => emitCoreEvent('core:document-learned', { id: 'a' }));
    expect([heard.length, sent]).toEqual([1, []]);
    await runWithTenant('cedar', () => emitCoreEvent('core:document-learned', { id: 'b' }));
    expect(sent).toEqual(['http://127.0.0.1:45991/api/learn']);
  } finally { dropPluginSubscriptions('echo'); }
});

test('the addresses and the name of this machine are this server; another machine is not', () => {
  const addresses = Object.values(os.networkInterfaces()).flatMap((list) => list ?? []).filter(({ family }) => family === 'IPv4').map(({ address }) => address);
  for (const host of [...addresses, os.hostname(), `${os.hostname().split('.')[0]}.local`, `${os.hostname().split('.')[0]}.some-net.ts.net`]) {
    expect([host, isOwnServer(new URL(`http://${host}:45991/api/learn`))]).toEqual([host, true]);
    expect([host, isOwnServer(new URL(`https://${host}/api/learn`))]).toEqual([host, true]); // a proxy in front of it
    expect([host, isOwnServer(new URL(`http://${host}:11434/api/embed`))]).toEqual([host, false]);
  }
  expect(isOwnServer(new URL('http://192.0.2.77:45991/api/learn'))).toBe(false);
  expect(isOwnServer(new URL('https://example.com/api/learn'))).toBe(false);
});
