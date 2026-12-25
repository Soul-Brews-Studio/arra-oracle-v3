/** The words of the own arra are for the own arra, also where the shell speaks to another one; and nothing of that other one is read, written or asked. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer(), embedder = madeUpEmbedder(), here = ownArra('beside', { liveServer: server.url, embedder: embedder.url });
const other = path.join(here.home, 'other-arra');
afterAll(() => { server.stop(); embedder.stop(); });
const filesOf = (folder: string) => fs.readdirSync(folder, { recursive: true }).map(String).sort()
  .map((name) => `${name} ${fs.statSync(path.join(folder, name)).size} ${fs.statSync(path.join(folder, name)).mtimeMs}`);

beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  here.put('other-arra/oracle.db', 'the index of somebody else\n');
  await here.arra(['~/notes']);
  server.asked();
});

/** What a shell can say about another arra. */
const SHELLS: Array<[what: string, env: Record<string, string>]> = [
  ['another server', { ORACLE_API: server.url }],
  ['another server for agents', { ORACLE_HTTP_URL: server.url, NEO_ARRA_API: server.url }],
  ['another data folder', { ORACLE_DATA_DIR: other }],
  ['the vectors of another arra', { ORACLE_DATA_DIR: other, ORACLE_VECTOR_IDENTITY_PATH: path.join(other, 'ids.json') }],
  ['another index', { ORACLE_DB_PATH: path.join(other, 'oracle.db'), ORACLE_REPO_ROOT: other }],
  ['the keys of another server', { ARRA_API_KEY: 'k', ARRA_API_TOKEN: 't', ORACLE_MCP_HTTP_TOKEN: 'm' }],
  ['the spaces of another server', { ORACLE_TENANT_TOKENS: '{"team":"s"}', ORACLE_TENANT_ID: 'team' }],
  ['the database and the port of some program', { DATABASE_URL: 'postgres://localhost/shop', PORT: '3000' }],
];

describe('a shell that names', () => {
  test.each(SHELLS)('%s', async (_what, env) => {
    const before = filesOf(other), answer = await here.arra(['where is the spare key'], { env });
    expect(answer.out).toStartWith('The spare key is with Auntie Muai.\n   ~/notes/2026-03-05.md');
    expect((await here.arra(['remember', 'The well is dry.'], { env })).out).toStartWith('Kept.\n   ~/arra/told/');
    expect((await here.arra(['how is the well'], { env })).out).toStartWith('The well is dry.\n');
    expect((await here.arra(['forget', 'that'], { env })).out).toStartWith('Forgotten: The well is dry.');
    expect(filesOf(other)).toEqual(before);
    expect(server.asked()).toEqual([]);
  });
});

test('a server named for this one command is the one that is meant: a question to it is refused as before', async () => {
  const { code, err } = await here.arra(['--at', server.url, 'where', 'is', 'the', 'key']);
  expect(err).toContain('unknown command');
  expect(code).toBe(1);
  expect(server.asked()).toEqual([]);
});
