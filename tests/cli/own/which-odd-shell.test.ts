/** What a shell says to some server, or to some program, shuts nobody out of the own arra and leads nobody astray. (Of another arra: which-beside-another.) */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('odd-shell', { embedder: embedder.url }), QUESTION = ['where is the spare key'];
afterAll(embedder.stop);
const ANSWERED = { code: 0, out: expect.stringContaining('The spare key is with Auntie Muai.'), err: '' };
/** A project that names a server. Only the words are for the own arra there. */
const team = path.dirname(path.dirname(here.put('team/.arra/config.json', '{"default":"team","targets":{"team":"http://127.0.0.1:1"}}')));
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
});

describe('it is answered where the shell has', () => {
  test.each<[what: string, env: Record<string, string>]>([
    ['the keys of some server', { ARRA_API_KEY: 'k', ARRA_API_TOKEN: 't', ORACLE_MCP_HTTP_TOKEN: 'm' }],
    ['the spaces of some server', { ORACLE_TENANT_TOKENS: '{"team":"s"}', ORACLE_TENANT_ID: 'team' }],
    ['the database and the port of some program', { DATABASE_URL: 'postgres://localhost/shop', PORT: '3000' }],
  ])('%s', async (_what, env) => {
    const older = await here.arra(['search', 'spare', 'key'], { env });
    for (const said of [await here.arra(QUESTION, { env }), await here.arra(QUESTION, { env, cwd: team }), older]) {
      expect(said).toEqual(ANSWERED);
    }
  });

  test('a port that is none', async () => expect(await here.arra(QUESTION, { env: { PORT: '/tmp/shop.sock' } })).toEqual(ANSWERED));
});

test('what is kept goes into no vectors of another arra, by a word or by an older command', async () => {
  const other = path.dirname(here.put('other/readme', 'x')), at = (name: string) => path.join(other, name);
  const env = { ORACLE_VECTOR_IDENTITY_PATH: at('ids.json'), ORACLE_VECTOR_DB_PATH: at('vectors'), ORACLE_STORAGE_BACKEND: 'postgres' };
  for (const word of ['remember', 'learn']) expect(await here.arra([word, 'The well is dry.'], { env })).toMatchObject({ code: 0, err: '' });
  expect(fs.readdirSync(other)).toEqual(['readme']);
});

test('a program that somebody\'s test starts does not touch the notes, and makes no arra', async () => {
  const nobody = ownArra('in-a-test'), env = { NODE_ENV: 'test' }, told = () => fs.readdirSync(path.join(here.root, 'told')), before = told();
  for (const [home, words] of [[here, ['remember', 'x']], [here, QUESTION], [nobody, ['remember', 'x']], [nobody, ['mcp', '~/arra']]] as const) {
    const { code, out, err } = await home.arra([...words], { env });
    expect([words, code, out, err]).toEqual([words, 1, '', expect.stringContaining('a test must not touch your notes. Type: unset NODE_ENV')]);
  }
  expect([told(), fs.existsSync(nobody.root)]).toEqual([before, false]);
});
