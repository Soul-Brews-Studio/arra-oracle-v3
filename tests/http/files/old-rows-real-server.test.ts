// A started server over a database that already holds rows: a file a private space owns (by a row, by its folder, by its real path) is opened
// and moved through no other space's row, whoever wrote that row; the caller's own notes and the documents of the indexer read as ever.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { beforeTheServer, code, master, admin, OTHERS, put, relic, rows, SECRET, SETTINGS, sow, text } from '@tests/_support/file-owner-kit.ts';

/** Files of the private space, and what makes each one its own. */
const PRIVATE = {
  'by its row': 'ψ/memory/learnings/by-row.md', 'by its folder': 'ψ/tenants/relic/by-folder.md', 'by its project': 'github.com/acme/relic/ψ/memory/learnings/by-project.md',
  'by its real path': 'ψ/memory/learnings/real/by-link.md', 'by a hard link': 'ψ/memory/learnings/by-hard-link.md', 'outside ψ, by its row': 'docs/by-row.txt',
};
const WRITERS = ['import-obsidian', 'indexer', 'oracle_learn', 'import-obsidian:owner', null];
const NOTE = `---\ntitle: made up\n---\n\n${SECRET}\n`;
let server: StartedServer, member = '';
beforeAll(async () => {
  for (const file of Object.values(PRIVATE)) put(file, NOTE);
  fs.symlinkSync(join(code, 'ψ/memory/learnings/real'), join(code, 'ψ/linked'));
  fs.linkSync(join(code, PRIVATE['by a hard link']), join(code, 'ψ/memory/learnings/other-name.md'));
  put('ψ/memory/learnings/own.md', '# Own\n\nown note\n');
  for (const name of ['theirs', 'theirs2']) put(`ψ/memory/learnings/${name}.md`, '# Theirs\n\nacme note\n');
  put('ψ/memory/learnings/shared.md', '# Shared\n\nshared note\n');
  for (const name of ['corpus', 'unsigned', 'owner', 'posted', 'learned', 'turned']) put(`docs/${name}.txt`, `file of ${name}`);
  await beforeTheServer(async (sqlite) => {
    sow(sqlite, [
      { id: 'r1', space: 'relic', by: 'oracle_learn', file: PRIVATE['by its row'] },
      { id: 'r2', space: 'relic', by: 'oracle_learn', file: 'ψ/linked/by-link.md' },
      { id: 'r3', space: 'relic', by: 'oracle_learn', file: 'ψ/memory/learnings/other-name.md' },
      { id: 'r4', space: 'relic', by: 'mine', type: 'doc', file: PRIVATE['outside ψ, by its row'] },
      ...Object.values(PRIVATE).flatMap((file, i) => WRITERS.map((by, j) => ({ id: `old-${i}-${j}`, file, by, type: j % 2 ? 'learning' : 'doc', body: `copy of ${SECRET}` }))),
      { id: 'own', by: 'oracle_learn', file: 'ψ/memory/learnings/own.md' }, { id: 'own-posted', by: 'import-obsidian', type: 'doc', file: 'ψ/memory/learnings/own.md' },
      { id: 'shared', by: 'indexer', file: 'ψ/memory/learnings/shared.md' }, { id: 'shared-acme', space: 'acme', by: 'indexer', file: 'ψ/memory/learnings/shared.md' },
      { id: 'theirs', space: 'acme', by: 'oracle_learn', file: 'ψ/memory/learnings/theirs.md' }, { id: 'on-theirs', by: 'import-obsidian', type: 'doc', file: 'ψ/memory/learnings/theirs.md' },
      { id: 'pointed', by: 'oracle_learn', file: 'ψ/memory/learnings/theirs2.md' }, { id: 'theirs2', space: 'acme', by: 'oracle_learn', file: 'ψ/memory/learnings/theirs2.md' },
      { id: 'corpus', by: 'indexer', type: 'security-corpus', file: 'docs/corpus.txt' }, { id: 'unsigned', by: null, type: 'doc', file: 'docs/unsigned.txt' },
      { id: 'owner', by: 'import-obsidian:owner', file: 'docs/owner.txt' }, { id: 'posted', by: 'import-obsidian', type: 'doc', file: 'docs/posted.txt' },
      { id: 'learned', by: 'oracle_learn', file: 'docs/learned.txt' }, { id: 'turned', by: 'indexer', file: 'docs/turned.txt' },
    ]);
    const { mintMemberToken } = await import('@/connect/store.ts');
    member = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'acme', scope: 'write', createdBy: 'test' }).token;
  });
  server = await startServer({ timeoutMs: 45_000, env: SETTINGS });
}, 60_000);
afterAll(async () => { await server?.stop(); });

const ask = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
  const res = await fetch(`${server.baseUrl}/api/v1/${path}`, { method, redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, text: await res.text() };
};
const callers = () => ({ ...OTHERS, 'a member token': { authorization: `Bearer ${member}` }, 'the master token': master, "the admin's login": admin, 'every space, the master token': { ...master, 'x-oracle-tenant': '*' } });

for (const [i, [why, file]] of Object.entries(PRIVATE).entries()) {
  test(`a private space's file (${why}) opens through no other row and no path`, async () => {
    const q = encodeURIComponent(file);
    for (const [who, headers] of Object.entries(callers())) {
      for (const path of [`read?file=${q}`, `file?path=${q}`, `file?path=${q}&project=${encodeURIComponent('github.com/acme/relic')}`, ...WRITERS.map((_, j) => `read?id=old-${i}-${j}`)]) {
        const { status, text: got } = await ask('GET', path, headers);
        expect([who, path, status >= 400, got.includes(SECRET)]).toEqual([who, path, true, false]);
      }
    }
  }, 30_000);

  test(`a private space's file (${why}) is moved by no other space, and nothing is written`, async () => {
    const before = [text(file), rows('SELECT id, tier, updated_at FROM oracle_documents ORDER BY id')];
    for (const [who, headers] of Object.entries(callers())) {
      const moved = await ask('POST', 'tiers/move', headers, { source_file: file, tier: 'archive' });
      expect([who, moved.status >= 400]).toEqual([who, true]);
      const put_ = await ask('PUT', `learn/old-${i}-1`, headers, { tier: 'archive', pattern: 'made-up change' });
      expect([who, put_.status >= 400]).toEqual([who, true]);
    }
    expect([text(file), rows('SELECT id, tier, updated_at FROM oracle_documents ORDER BY id')]).toEqual(before);
    expect(fs.existsSync(join(code, 'ψ/memory/tier-overrides.json'))).toBe(false);
  }, 30_000);
}

test("the private space's own rows open its file, whoever else names them", async () => {
  expect((await ask('GET', 'read?id=r1', relic)).text).toContain(SECRET);
  expect((await ask('GET', `read?file=${encodeURIComponent(PRIVATE['by its row'])}`, relic)).text).toContain(SECRET);
  expect((await ask('GET', `file?path=${encodeURIComponent(PRIVATE['by its row'])}`, relic)).text).toContain(SECRET);
});

test("the caller's own notes and a note two open spaces hold read as before", async () => {
  for (const id of ['own', 'own-posted']) expect((await ask('GET', `read?id=${id}`)).text).toContain('own note');
  expect((await ask('GET', `file?path=${encodeURIComponent('ψ/memory/learnings/own.md')}`)).text).toContain('own note');
  expect((await ask('GET', 'read?id=shared')).text).toContain('shared note');
  expect((await ask('GET', 'read?id=shared-acme', OTHERS['a named space with its token'])).text).toContain('shared note');
});

test('outside ψ a file is a document when the indexer or the owner wrote its row, or nobody signed it', async () => {
  const opens = async (name: string) => [(await ask('GET', `file?path=docs/${name}.txt`)).text, (await ask('GET', `read?file=docs/${name}.txt`)).text, (await ask('GET', `read?id=${name}`)).text].map((got) => got.includes(`file of ${name}`));
  for (const name of ['corpus', 'unsigned', 'owner']) expect([name, await opens(name)]).toEqual([name, [true, true, true]]);
  for (const name of ['posted', 'learned', 'turned']) expect([name, await opens(name)]).toEqual([name, [false, false, false]]);
  expect((await ask('GET', 'read?id=posted')).text).toContain('text of posted'); // its own stored text still answers
});

test("a posted row opens no other space's note, by path or by id, and moves none; nor does a learning pointed at one", async () => {
  const file = 'ψ/memory/learnings/theirs.md', q = encodeURIComponent(file), before = [text(file), text('ψ/memory/learnings/theirs2.md')];
  for (const path of [`read?file=${q}`, `file?path=${q}`, 'read?id=on-theirs', `read?id=on-theirs&file=${q}`]) for (const headers of [{}, master]) {
    const { status, text: got } = await ask('GET', path, headers);
    expect([path, status, got.includes('acme note')]).toEqual([path, 404, false]);
  }
  const acme = OTHERS['a named space with its token']!;
  for (const path of [`read?file=${q}`, `file?path=${q}`, 'read?id=theirs']) expect([path, (await ask('GET', path, acme)).text.includes('acme note')]).toEqual([path, true]);
  for (const source_file of [file, 'ψ/memory/learnings/theirs2.md']) {
    const { status, text: said } = await ask('POST', 'tiers/move', master, { source_file, tier: 'archive' });
    expect([status, said.includes('no note of its own to move')]).toEqual([404, true]);
  }
  expect((await ask('PUT', 'learn/pointed', {}, { tier: 'archive' })).status).toBe(404);
  expect([text(file), text('ψ/memory/learnings/theirs2.md')]).toEqual(before);
});

test("a note two open spaces hold is moved and brought back by each, on its own row; the caller's own note is moved", async () => {
  const acme = OTHERS['a named space with its token']!, tiers = () => rows<{ tier: string }>("SELECT tier FROM oracle_documents WHERE id IN ('shared', 'shared-acme') ORDER BY id").map((row) => row.tier);
  for (const [headers, during] of [[acme, ['learning', 'archive']], [{}, ['archive', 'learning']]] as const) {
    expect((await ask('POST', 'tiers/move', headers, { source_file: 'ψ/memory/learnings/shared.md', tier: 'archive' })).status).toBe(200);
    expect(tiers()).toEqual([...during]);
    expect((await ask('POST', 'tiers/move', headers, { source_file: 'ψ/memory/learnings/shared.md', tier: 'learning' })).status).toBe(200);
    expect(tiers()).toEqual(['learning', 'learning']);
  }
  expect((await ask('POST', 'tiers/move', {}, { source_file: 'ψ/memory/learnings/own.md', tier: 'archive' })).status).toBe(200);
  expect(rows<{ tier: string }>("SELECT tier FROM oracle_documents WHERE id = 'own'")).toEqual([{ tier: 'archive' }]);
});
