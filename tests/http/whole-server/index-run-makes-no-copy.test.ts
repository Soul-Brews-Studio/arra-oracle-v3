// A private space learns a note, then the owner lets the default space index the notes root. On the whole server: the run makes no
// row of it for anybody else and queues nothing; a copy an older build made answers at no door, also under its id with slashes in
// it; and the dry run counts that copy, and the note's file in the shared folder.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master'), token = secret('vault');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: `vault-a=${token}`, GHQ_ROOT: tempDir('norow-ghq-'), ORACLE_DATA_DIR: tempDir('norow-data-'), ORACLE_INDEXER_ENQUEUE: '1' });
server.addSpaceRow('vault-a');
const { sqlite } = server.dbMod, repo = path.join(server.scratch, 'repo'), dir = 'ψ/memory/learnings';
const { countPrivateLeft } = await import('@/cli/notes/left-count.ts');
const words = (word: string) => Array.from({ length: 40 }, (_, i) => `Line ${i} about the ${word} lantern, made up and long enough to be cut into parts.`).join('\n\n');
const OLD = 'learning_2026-12-03_moss', FILE = `${dir}/2026-12-03_moss.md`, COPY = `learning_github.com/acme/app/${FILE}_0`;
const add = (id: string, file: string, by: string, space: string, text: string) => {
  const now = Date.now();
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier) VALUES (?1, ?2, 'learning', ?3, '[]', ?4, ?4, ?4, ?5, 'learning')").run(id, space, file, now, by);
  sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, text);
};
const outside = () => (sqlite.query("SELECT f.id FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH 'zircon' AND d.tenant_id <> 'vault-a'").all() as Array<{ id: string }>).map((row) => row.id);
const jobs = () => (sqlite.query('SELECT doc_id AS id FROM indexing_jobs').all() as Array<{ id: string }>).map((row) => row.id);
const get = (url: string, headers: Record<string, string>) => server.ask('GET', url, headers);

test('the run makes no row of it and queues nothing; a copy that was there answers nowhere and is counted', async () => {
  fs.mkdirSync(path.join(repo, dir), { recursive: true });
  fs.writeFileSync(path.join(repo, `${dir}/2026-12-01_open.md`), words('harbour'));
  fs.writeFileSync(path.join(repo, FILE), words('zircon moss')); // as an older build left a note of the space
  add(OLD, FILE, 'oracle_learn', 'vault-a', words('zircon moss'));
  add(COPY, `github.com/acme/app/${FILE}`, 'indexer', 'default', words('zircon moss'));
  sqlite.exec("DELETE FROM settings WHERE key = 'private_closed_notes'"); // all of this was there before this build's first start
  const learned = await server.ask('POST', '/api/v1/learn', asSpace('vault-a', token), { pattern: words('zircon') });
  expect([learned.status, sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE tenant_id = 'vault-a'").get()]).toEqual([200, { n: 2 }]);

  const nowhere = async () => {
    for (const headers of [{}, asSpace('default')]) {
      const doc = await get(`/api/v1/doc/${encodeURIComponent(COPY)}`, headers);
      expect([doc.status, /zircon/.test(doc.text)]).toEqual([404, false]);
      for (const url of ['/api/v1/search?q=zircon&mode=fts', '/api/v1/search?q=lantern&mode=fts&limit=100', '/api/v1/list?limit=100', `/api/v1/read?id=${encodeURIComponent(COPY)}`]) {
        const { text } = await get(url, headers);
        expect([url, /zircon (moss )?lantern/.test(text), text.includes('2026-12-03_moss.md_0') && !url.includes('read')]).toEqual([url, false, false]);
      }
    }
  };
  await nowhere();
  expect(countPrivateLeft(sqlite, repo)).toMatchObject({ copies: 1, files: 1 });

  const run = await server.ask('POST', '/api/v1/indexer/reindex', { ...bearer(master), ...asSpace('default') }, {});
  expect([run.status, run.text.slice(0, 200)]).toEqual([200, expect.any(String)]);
  expect((await get('/api/v1/search?q=harbour&mode=fts', {})).text).toContain('harbour'); // the run did index
  expect(outside()).toEqual([]);
  const mine = new Set((sqlite.query("SELECT id FROM oracle_documents WHERE tenant_id = 'vault-a'").all() as Array<{ id: string }>).map((row) => row.id));
  expect(jobs().filter((id) => mine.has(id) || /moss/.test(id))).toEqual([]);
  await nowhere();
}, 60_000);
