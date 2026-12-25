// What a refusal tells a person to run on the machine is run here as it stands, against a server started like the real one: curl shows the 8 digits, which add a
// passkey, and removes one with the master token. The page and the docs name the same address.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { REPO_ROOT, startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { SoftPasskey } from './soft-passkey.ts';

const MASTER = 'made-up-master', ORIGIN = 'https://box.example.test';
let arra: StartedServer;
beforeAll(async () => { arra = await startServer({ env: { ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0', ORACLE_MCP_HTTP_TOKEN: MASTER } }); });
afterAll(async () => { await arra?.stop(); });

/** As it arrives through the relay from another device. */
const ask = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${arra.baseUrl}/api/v1/auth/${path}`, { method, headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin', host: 'box.example.test', 'x-forwarded-for': '100.64.0.7', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, body: await res.json() as any };
};
/** Runs it, at the port this server really has: it was started on port 0, and the text names the port of the settings. */
const run = (command: string) => {
  const here = command.replaceAll(/127\.0\.0\.1:\d+/g, `127.0.0.1:${arra.port}`);
  expect(here).toContain(`http://127.0.0.1:${arra.port}/api/`);
  return Bun.spawnSync(['sh', '-c', here], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ORACLE_MCP_HTTP_TOKEN: MASTER }, stdout: 'pipe' }).stdout.toString();
};
const command = (text: string, start: string) => text.slice(text.indexOf(start)).split(/\. /)[0]!;

test('add: refused, the command shows a code, and the code adds the passkey; remove: refused, and the command removes it', async () => {
  const refused = await ask('POST', 'passkey/register/options', {});
  expect(refused.status).toBe(401);
  const { code } = JSON.parse(run(command(refused.body.error, 'curl -s')));
  const key = await SoftPasskey.create(), first = await ask('POST', 'passkey/register/options', { setupCode: code });
  expect((await ask('POST', 'passkey/register/verify', { setupCode: code, response: await key.register(first.body.options, ORIGIN) })).status).toBe(200);
  const kept = await ask('DELETE', `passkeys/${key.credentialId}`);
  expect([kept.status, (await ask('GET', 'passkeys')).body.passkeys.length]).toEqual([401, 1]);
  expect(JSON.parse(run(command(kept.body.error, 'curl -X DELETE').replace('<id>', key.credentialId)))).toEqual({ success: true });
  expect((await ask('GET', 'passkeys')).body.passkeys).toEqual([]);
});

test('the page and the docs name the address that answers', () => {
  for (const file of ['frontend/src/components/PasskeysCard.tsx', 'docs/getting-started.md']) {
    const named = [...readFileSync(`${REPO_ROOT}/${file}`, 'utf8').matchAll(/127\.0\.0\.1:\d+(\/api\/[\w/-]*setup-code)/g)].map((m) => m[1]);
    expect([file, named.length > 0, [...new Set(named)]]).toEqual([file, true, ['/api/v1/auth/passkey/setup-code']]);
  }
});
