// The body never opens the door: the refusal comes before anything reads it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { MASTER, bearer, masterKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof masterKit>>;
beforeAll(async () => { kit = await masterKit({ ORACLE_MCP_HTTP_TOKEN: MASTER }); });
afterAll(() => kit.close());

const JSON_TYPE = { 'content-type': 'application/json' };
const form = new FormData();
form.set('sessions', 'true');
const BODIES: Record<string, { body?: BodyInit; headers?: Record<string, string> }> = {
  'no body': {},
  'an object that asks': { body: '{"sessions":true}', headers: JSON_TYPE },
  'an object that does not': { body: '{"subject":"kite"}', headers: JSON_TYPE },
  'an array': { body: '[{"sessions":true}]', headers: JSON_TYPE },
  'nested arrays': { body: '[[{"includeSessions":true}]]', headers: JSON_TYPE },
  'a string': { body: '"sessions"', headers: JSON_TYPE },
  'null': { body: 'null', headers: JSON_TYPE },
  'broken JSON': { body: '{"sess\\u0069ons":', headers: JSON_TYPE },
  'text': { body: 'sessions=1', headers: { 'content-type': 'text/plain' } },
  'a form': { body: new URLSearchParams({ sessions: 'true' }) },
  'a multipart form': { body: form },
  'bytes with no type': { body: new Uint8Array([0, 1, 2]) },
  'a command': { body: '{"command":"version"}', headers: JSON_TYPE },
};
for (const [name, { body, headers }] of Object.entries(BODIES)) {
  test(`${name}: refused before the plugin sees it`, async () => {
    for (const path of ['/api/plugins/oracle-dig', '/api/plugins/oracle-dig?sessions=1', '/api/plugins/arra', '/api/zz-run/now', '/api/export/test-connection', '/api/plugins/skills/add']) {
      expect([path, (await kit.ask('POST', path, { body, headers })).status]).toEqual([path, 401]);
      expect([path, (await kit.ask('POST', path, { body, headers: { ...headers, ...bearer('a-guess') } })).status]).toEqual([path, 403]);
    }
    expect(kit.ran()).toBe(0);
  });
}
