// POST /api/doc through the whole app: which `source_file` a document may name, for every kind of caller, and what is stored.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { acme, admin, appHere, code, master, OPEN_LOCAL, OTHERS, put, relic, rows, SECRET, sow } from '@tests/_support/file-owner-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
beforeAll(async () => {
  put('ψ/memory/learnings/theirs.md', SECRET);
  put('docs/plain.txt', SECRET);
  for (const file of ['imported/there.md', 'imported/ψ/memory/there.md', 'docs/there.md']) put(file, SECRET);
  fs.symlinkSync(join(code, 'docs'), join(code, 'imported/linked'));
  fs.symlinkSync(join(code, 'nowhere.md'), join(code, 'imported/link.md'));
  ask = await appHere();
  sow((await import('@/db/index.ts')).sqlite, [
    { id: 't1', space: 'acme', by: 'oracle_learn', file: 'ψ/memory/learnings/theirs.md' }, { id: 't2', space: 'cedar', by: 'import-obsidian', type: 'doc', file: 'imported/taken.md' },
  ]);
}, 60_000);

const post = (headers: Record<string, string>, source_file?: string, id?: string) =>
  ask('POST', 'doc', headers, { type: 'doc', content: 'made-up text', ...(source_file !== undefined ? { source_file } : {}), ...(id ? { id } : {}) });
const stored = () => rows<{ id: string; source_file: string; created_by: string }>("SELECT id, source_file, created_by FROM oracle_documents WHERE id NOT IN ('t1', 't2') ORDER BY rowid");
/** Paths that are no note and not the server's own. */
const FREE = ['docs/plain.txt', 'docs/plain.md', 'imported/there.md', 'imported/ψ/memory/there.md', 'imported/linked/there.md', 'imported/link.md', 'imported/x.txt', 'ψ/inbox/x.md', 'ψ/memory/x.txt', 'ψ/memory/.hidden/x.md', '.env', 'package.json'];
const NEVER = ['/etc/hosts', '../outside.md', 'ψ/../../outside.md', '', '..'];

test('a caller who is not the owner names a note or nothing; any other path is refused and nothing is stored', async () => {
  const before = stored().length;
  for (const [who, headers] of Object.entries(OTHERS)) for (const file of [...FREE, ...NEVER]) {
    const { status, text } = await post(headers, file);
    expect([who, file, [400, 401, 403].includes(status), text.includes(SECRET)]).toEqual([who, file, true, false]);
  }
  expect(stored()).toHaveLength(before);
});

test("nobody and a space with its token: a note's path, and the server's own", async () => {
  for (const [name, headers] of [['nobody', {}], ['acme', acme], ['relic', relic]] as const) {
    const taken = name !== 'relic'; // a private space names no file in the shared folder: such a row would shut it to its writer
    expect((await post(headers, `ψ/memory/learnings/new-${name}.md`, `note-${name}`)).status).toBe(taken ? 200 : 400);
    expect((await post(headers, undefined, `free-${name}`)).status).toBe(200);
    expect((await post(headers, `imported/same-${name}.md`, `same-${name}`)).status).toBe(200);
    expect(rows(`SELECT source_file, created_by FROM oracle_documents WHERE id LIKE '%-${name}' ORDER BY id`)).toEqual([
      { source_file: `imported/free-${name}.md`, created_by: 'import-obsidian' }, ...(taken ? [{ source_file: `ψ/memory/learnings/new-${name}.md`, created_by: 'import-obsidian' }] : []), { source_file: `imported/same-${name}.md`, created_by: 'import-obsidian' },
    ]);
  }
});

test("the owner names any relative path, and the row says it was the owner", async () => {
  expect((await post(master, 'docs/plain.txt', 'by-master')).status).toBe(200);
  expect((await post(admin, 'docs/of-admin.txt', 'by-admin')).status).toBe(200);
  expect(rows("SELECT id, created_by FROM oracle_documents WHERE id LIKE 'by-%' ORDER BY id")).toEqual([{ id: 'by-admin', created_by: 'import-obsidian:owner' }, { id: 'by-master', created_by: 'import-obsidian:owner' }]);
  expect(await ask('GET', 'file?path=docs/plain.txt')).toEqual({ status: 200, text: SECRET });
  for (const file of NEVER) expect([file, (await post(master, file)).status]).toEqual([file, 400]);
});

test('a file another space has is refused, the owner included, under any spelling', async () => {
  const before = stored().length;
  for (const headers of [{}, master, admin]) for (const file of ['ψ/memory/learnings/theirs.md', 'ψ/memory//learnings/./theirs.md', 'ψ/memory/learnings/THEIRS.md', 'ψ/tenants/relic/x.md', 'github.com/acme/relic/ψ/memory/x.md']) {
    expect([file, (await post(headers, file)).status >= 400]).toEqual([file, true]);
  }
  expect((await post({}, undefined, 'taken')).status).toBe(400);
  expect(stored()).toHaveLength(before);
});

test("an id cannot lead out of the server's own folder", async () => {
  for (const id of ['../ψ/memory/learnings/theirs', '../../etc/x', 'a/../../docs/y']) expect([id, (await post({}, undefined, id)).status]).toEqual([id, 400]);
});

test('an open local server: the person at the machine is the owner', async () => {
  const undo = setEnv(OPEN_LOCAL);
  try {
    expect((await post({ host: 'localhost:47000' }, 'docs/mine.txt', 'open-1')).status).toBe(200);
    expect((await post({ host: 'localhost:47000', 'x-arra-peer-ip': '100.64.0.7' }, 'docs/far.txt', 'open-2')).status).toBe(403);
    expect((await post({ host: 'localhost:47000', origin: 'https://zz.example.test', 'sec-fetch-site': 'cross-site' }, 'docs/site.txt', 'open-3')).status).toBeGreaterThanOrEqual(400);
  } finally { undo(); }
  expect(rows("SELECT id, created_by FROM oracle_documents WHERE id LIKE 'open-%'")).toEqual([{ id: 'open-1', created_by: 'import-obsidian:owner' }]);
});

test('the Obsidian import: a new path under imported/ for anyone, in any folder; no file is made, none is opened or changed, and a space keeps its path', async () => {
  const file = 'imported/zz/Daily notes/My note.md', q = encodeURIComponent(file);
  expect((await post(acme, file, 'import-1')).status).toBe(200);
  expect((await post({}, 'imported/zz/other.md', 'import-2')).status).toBe(200);
  expect(rows("SELECT created_by FROM oracle_documents WHERE id LIKE 'import-%'")).toEqual([{ created_by: 'import-obsidian' }, { created_by: 'import-obsidian' }]);
  expect(fs.existsSync(join(code, 'imported/zz'))).toBe(false);
  for (const headers of [{}, master, relic]) expect((await post(headers, file)).status).toBe(400); // acme has it
  put(file, SECRET); // a file that comes to lie there later
  for (const path of [`read?file=${q}`, `file?path=${q}`, 'read?id=import-1']) for (const headers of [{}, acme]) expect([path, (await ask('GET', path, headers)).text.includes(SECRET)]).toEqual([path, false]);
  expect((await ask('POST', 'tiers/move', acme, { source_file: file, tier: 'archive' })).status).toBe(200); // the row's tier, noted beside the notes
  expect(fs.readFileSync(join(code, file), 'utf8')).toBe(SECRET);
});

test("an id cannot name a file that lies in the server's own folder", async () => {
  for (const id of ['there', 'ψ/memory/there']) expect([id, (await post({}, undefined, id)).status]).toEqual([id, 403]);
});
