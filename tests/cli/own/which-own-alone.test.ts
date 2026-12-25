/** On a machine without another arra the older commands answer from the own one, in their own process: no server is asked, and none is looked for. */
import { beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('alone'), project = path.join(here.home, 'project');
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  fs.mkdirSync(project);
  await here.arra(['notes']);
});

describe('an older command answers from the own arra', () => {
  test.each(['list', 'search spare key', 'find key'])('arra %s', async (words) => {
    const { code, out } = await here.arra(words.split(' '), { cwd: project });
    expect(out).toContain('The spare key is with Auntie Muai.');
    expect(code).toBe(0);
  });

  test('arra status names its folder', async () => {
    expect((await here.arra(['status'])).out).toContain(path.join(here.root, '.arra', 'oracle.db'));
  });

  test('arra ask says what the question says without it', async () => {
    const [asked, plain] = [await here.arra(['ask', 'where is the spare key']), await here.arra(['where is the spare key'])];
    expect(asked.out).toStartWith('The spare key is with Auntie Muai.\n   ~/notes/2026-03-05.md');
    expect(asked).toEqual(plain);
  });
});

describe('a command about a server says that there is none and that none is needed', () => {
  test('arra doctor', async () => {
    const { code, out } = await here.arra(['doctor']);
    expect(out).toStartWith(`Your own arra answers here, from ${here.root}. It needs no server, so there is none to look at.\nI know 1 note`);
    expect(code).toBe(0);
  });

  test.each([
    ['config show', '(your own arra, without a server)'], ['server status', 'No server is running for your own arra, and it needs none.'],
    ['health', 'none (your own arra needs no server)'], ['session list', path.basename(here.root)],
  ])('arra %s', async (words, said) => {
    const { code, out } = await here.arra(words.split(' '));
    expect(out).toContain(said);
    expect(out).not.toContain('47778');
    expect(code).toBe(0);
  });
});

describe('nobody is shut out by a shell that has', () => {
  test.each<[what: string, env: Record<string, string>]>([
    ['the keys of some server', { ARRA_API_KEY: 'k', ARRA_API_TOKEN: 't', ORACLE_MCP_HTTP_TOKEN: 'm' }],
    ['the spaces of some server', { ORACLE_TENANT_TOKENS: '{"team":"s"}', ORACLE_TENANT_ID: 'team' }],
    ['the database and the port of some program', { DATABASE_URL: 'postgres://localhost/shop', PORT: '3000' }],
  ])('%s', async (_what, env) => {
    const [question, older] = [await here.arra(['where is the spare key'], { env }), await here.arra(['search', 'spare', 'key'], { env })];
    expect(question.out).toStartWith('The spare key is with Auntie Muai.\n');
    expect(older.out).toContain('Auntie Muai');
    expect(question.err + older.err).toBe('');
  });
});

test('nobody was asked anything but whether an arra is there, once', () => expect(here.refused()).toEqual(['/api/v1/ping']));

test('a data folder that the shell names is another arra: an older command looks for its server, as ever', async () => {
  const { code, out } = await here.arra(['list'], { env: { ORACLE_DATA_DIR: path.join(here.home, 'other-arra') } });
  expect(here.refused().slice(1)).toEqual(['/api/list']);
  expect(out).not.toContain('Auntie Muai');
  expect(code).toBe(1);
});
