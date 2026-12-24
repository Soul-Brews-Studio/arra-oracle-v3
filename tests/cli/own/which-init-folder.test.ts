/** `arra init` gives a project a folder .arra of its own. That is no own arra: what is typed in the project goes on asking the server, and `arra mcp` too. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer(), here = ownArra('init-folder', { liveServer: server.url }), project = path.join(here.home, 'project');
afterAll(server.stop);

beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The wifi at the beach house is called BaanTalay.\n');
  await here.arra(['~/notes']);
  here.put('project/ψ/memory/learnings/deploy.md', '# Deploy\n\nRoll back first, ask why later.\n');
  expect((await here.arra(['init', project])).code).toBe(0);
  server.asked();
});

test('the older commands ask the server there, for what they always asked', async () => {
  const at = 'localhost:47778/api';
  const commands = {
    status: `GET ${at}/arra/status`, 'search key': `GET ${at}/search?q=key&limit=10&offset=0&type=all`, list: `GET ${at}/list?type=all&limit=20`,
    'session list': `GET ${at}/sessions`, 'learn Roll back.': `POST ${at}/learn [content-type: application/json] {"pattern":"Roll back."}`,
  };
  for (const [words, asked] of Object.entries(commands)) {
    expect((await here.arra(words.split(' '), { cwd: project })).code).toBe(0);
    expect([words, server.asked()]).toEqual([words, [asked]]);
  }
});

test('the words of the own arra are for the own arra there, too', async () => {
  const { out } = await here.arra(['what is the wifi at the beach house called'], { cwd: project });
  expect(out).toContain('The wifi at the beach house is called BaanTalay.');
  expect(server.asked()).toEqual([]);
});
