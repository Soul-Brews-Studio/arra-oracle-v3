/** `arra serve` is an older command, and a server is what the shell says. Without another arra it serves the own one, and asks for the key that is named. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { startServer } from '@tests/_support/started-server.ts';

test('behind the key of the shell', async () => {
  const here = ownArra('own-server'), program = path.join(import.meta.dir, '../../../cli/src/cli.ts');
  await here.arra(['remember', 'The well is dry.']);
  const without = Object.fromEntries(Object.keys(process.env).map((name) => [name, undefined])); // what this test itself runs with
  const env = { ...without, ...here.environment({ ARRA_API_KEY: 'made-up', ORACLE_PORT: '0' }) };
  const server = await startServer({ cmd: [process.execPath, program, 'serve', 'foreground'], cwd: here.home, env });
  try {
    const at = `${server.baseUrl}/api/v1/search?q=well`;
    expect((await fetch(at)).status).toBe(401);
    expect(await (await fetch(at, { headers: { authorization: 'Bearer made-up' } })).text()).toContain('The well is dry.');
  } finally { await server.stop(); }
}, 30_000);
