// privateSpaceOwns: by a folder, a project, a row, with and without the file on disk; the server's own ψ stays the default space's.
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { fileOfAnotherSpace, privateSpaceOwns } from '@/tools/file-owner.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic,cedar' });
afterAll(undo);
const ghq = fs.realpathSync(tempDir('zz-owns-')), home = join(ghq, 'github.com/acme/relic');
const put = (file: string) => { fs.mkdirSync(join(file, '..'), { recursive: true }); fs.writeFileSync(file, 'x'); return file; };
const db = new Database(':memory:');
db.run('CREATE TABLE oracle_documents (source_file TEXT, tenant_id TEXT, id TEXT, type TEXT, created_by TEXT, index_hash TEXT)');
db.run("INSERT INTO oracle_documents (source_file, tenant_id) VALUES ('ψ/memory/Row.md', 'RELIC'), ('ψ/memory/open.md', 'acme'), ('ψ/memory/open.md', NULL)");
const owns = (input: string, real: string | null, caller?: string, root = ghq) => privateSpaceOwns(db, input, real, [root, ghq], caller);

test.each(['ψ/tenants/relic/x.md', 'ψ//tenants/./RELIC/x.md', 'github.com/acme/relic/ψ/x.md', 'ψ/memory/Row.md', 'ψ/memory//row.md', 'ψ\\memory\\row.md', 'ψ/memory/Ｒｏｗ.md'])('%s, with no file on disk: a private space owns it', (input) => {
  expect(owns(input, null, 'default')).toBe(true);
  expect(owns(input, null, undefined)).toBe(true);
  expect(owns(input, null, 'cedar')).toBe(true);
  expect(owns(input, null, 'relic')).toBe(false);
});

test('a project named after two private spaces is closed to each of them, and to everybody else', () => {
  for (const caller of ['relic', 'cedar', 'default', undefined]) expect([caller, owns('github.com/relic/cedar/ψ/x.md', null, caller)]).toEqual([caller, true]);
});

test('a file in the folder of a private space, named another way', () => {
  const file = put(join(ghq, 'ψ/tenants/relic/note.md'));
  fs.symlinkSync(join(ghq, 'ψ/tenants/relic'), join(ghq, 'ψ/alias'));
  expect(owns('ψ/alias/note.md', file, 'default')).toBe(true);
  expect(owns('ψ/alias/note.md', file, 'relic')).toBe(false);
});

test("a note nobody private has, and every note in the server's own ψ, whatever repository that lies in", () => {
  expect(owns('ψ/memory/open.md', null, 'default')).toBe(false);
  const file = put(join(home, 'ψ/memory/mine.md'));
  expect(owns('ψ/memory/mine.md', file, 'default', home)).toBe(false);
  expect(owns('github.com/acme/relic/ψ/memory/mine.md', file, 'default')).toBe(true);
});

const add = (file: string, space: string, by: string | null, id: string, type = 'learning', hash: string | null = null) => db.run('INSERT INTO oracle_documents VALUES (?, ?, ?, ?, ?, ?)', [file, space, id, type, by, hash]);
const mayNot = (file: string, caller: string) => fileOfAnotherSpace(db, file, null, [ghq, ghq], caller);
const dir = 'ψ/memory/learnings';

test("a private space's row beats a caller's own row, unless the indexer wrote it", () => {
  for (const by of ['oracle_learn', 'claude', null, 'import-obsidian', 'mine']) {
    add(`${dir}/r-${by}.md`, 'relic', by, `learning_r-${by}`); add(`${dir}/r-${by}.md`, 'default', 'indexer', `learning_r-${by}_0`);
    expect([by, owns(`${dir}/r-${by}.md`, null, 'default'), owns(`${dir}/r-${by}.md`, null, undefined), mayNot(`${dir}/r-${by}.md`, 'default'), mayNot(`${dir}/r-${by}.md`, 'relic')]).toEqual([by, true, true, true, by === 'import-obsidian']);
  }
  for (const by of ['indexer', 'retro_indexer']) {
    add(`${dir}/d-${by}.md`, 'relic', by, `relic:learning_d-${by}_0`);
    expect([by, owns(`${dir}/d-${by}.md`, null, 'default'), owns(`${dir}/d-${by}.md`, null, undefined)]).toEqual([by, true, true]); // nobody else has a row
    add(`${dir}/d-${by}.md`, 'default', 'oracle_learn', `learning_d-${by}`);
    expect([by, owns(`${dir}/d-${by}.md`, null, 'default'), owns(`${dir}/d-${by}.md`, null, undefined), owns(`${dir}/d-${by}.md`, null, 'acme')]).toEqual([by, false, false, true]);
  }
});

test('a posted row, and a learning whose id names another file, do not beat the row of an index run', () => {
  const rows: Array<[by: string, id: string, type: string, own: boolean]> = [['import-obsidian', 'learning_p0', 'learning', false], ['oracle_learn', 'learning_other', 'learning', false], ['indexer', 'learning_other_0', 'learning', false],
    ['oracle_learn', 'p3', 'learning', true], ['indexer', 'learning_ψ/memory/learnings/p4_2', 'learning', true], ['indexer', 'taken-from-the-note', 'learning', true], ['indexer', 'learning_psi_learn_ab12_x', 'learning', true], ['indexer', 'retro_x_0', 'retro', true]];
  for (const [i, [by, id, type, own]] of rows.entries()) {
    add(`${dir}/p${i}.md`, 'relic', 'indexer', `relic:learning_p${i}_0`); add(`${dir}/p${i}.md`, 'default', by, id, type);
    add(`${dir}/q${i}.md`, 'acme', 'indexer', `acme:learning_q${i}_0`); add(`${dir}/q${i}.md`, 'default', by, id.replace(/p(\d)/, 'q$1'), type);
    expect([i, by, id, owns(`${dir}/p${i}.md`, null, 'default'), mayNot(`${dir}/q${i}.md`, 'default')]).toEqual([i, by, id, !own, !own]);
  }
});

test("a file in a space's own folder stays its own, whoever else names it; another's folder is never", () => {
  add('ψ/tenants/relic/kept.md', 'relic', 'import-obsidian', 'k1'); add('ψ/tenants/relic/kept.md', 'default', 'indexer', 'k2', 'doc');
  add('ψ/tenants/acme/kept.md', 'acme', 'import-obsidian', 'k3'); add('ψ/tenants/acme/kept.md', 'default', 'indexer', 'k4', 'doc');
  expect([mayNot('ψ/tenants/relic/kept.md', 'relic'), mayNot('ψ/tenants/relic/kept.md', 'default'), mayNot('ψ/tenants/acme/kept.md', 'acme'), mayNot('ψ/tenants/acme/kept.md', 'default')]).toEqual([false, true, false, true]);
});

test("a private row that says learned is an index run's copy only with the id of the caller's own row; any doubt leaves the note private", () => {
  type Case = [what: string, mine: [by: string | null, id: string, type?: string], theirs: [id: string, hash: string | null], opens: boolean, theirsFirst?: boolean];
  const cases: Case[] = [
    ['the copy', ['oracle_learn', 'learning_N'], ['relic:learning_N', 'h'], true], ['its section', ['oracle_learn', 'learning_N'], ['relic:learning_N_3', 'h'], true],
    ['its chunk', ['oracle_learn', 'learning_N'], ['relic:learning_N_3__chunk_2', 'h'], true], ['of another type', ['oracle_learn', 'learning_N', 'decision'], ['relic:learning_N', 'h'], true],
    ['relic learned it', ['oracle_learn', 'learning_N'], ['learning_N-2', null], false], ['relic learned it and was indexed', ['oracle_learn', 'zz_N'], ['learning_N', 'h'], false],
    ['an id relic chose', ['oracle_learn', 'learning_N'], ['relic:learning_N', null], false], ['a run not finished', ['oracle_learn', 'learning_N'], ['relic:learning_N', ''], true],
    ['relic was first', ['oracle_learn', 'learning_N'], ['relic:learning_N', 'h'], false, true], ['another id', ['oracle_learn', 'zz_N'], ['relic:learning_N', 'h'], false],
    ['another name', ['mine', 'learning_N', 'doc'], ['relic:learning_N', 'h'], false], ['nobody signed it', [null, 'learning_N', 'doc'], ['relic:learning_N', 'h'], false],
    ['an id for another file', ['oracle_learn', 'learning_other'], ['relic:learning_other', 'h'], false], ['the prefix of another space', ['oracle_learn', 'learning_N'], ['cedar:learning_N', 'h'], false],
  ];
  for (const [i, [what, [by, id, type], [theirId, hash], opens, theirsFirst]] of cases.entries()) {
    const file = `${dir}/two${i}.md`, name = (one: string) => one.replace('N', `two${i}`);
    const relic = () => add(file, 'relic', 'oracle_learn', name(theirId), 'learning', hash);
    if (theirsFirst) relic();
    add(file, 'default', by, name(id), type);
    if (!theirsFirst) relic();
    expect([what, owns(file, null, 'default'), owns(file, null, undefined), mayNot(file, 'default'), owns(file, null, 'acme')]).toEqual([what, !opens, !opens, !opens, true]);
  }
});

test('a row of relic that is no copy keeps the note, whatever other rows are there', () => {
  const file = `${dir}/both.md`;
  add(file, 'default', 'oracle_learn', 'learning_both'); add(file, 'relic', 'oracle_learn', 'relic:learning_both', 'learning', 'h');
  expect(owns(file, null, 'default')).toBe(false);
  add(file, 'relic', 'oracle_learn', 'learning_both-2');
  expect(owns(file, null, 'default')).toBe(true);
  add(`${dir}/plain.md`, 'default', null, 'learning_plain'); add(`${dir}/plain.md`, 'relic', null, 'relic:learning_plain', 'learning', 'h'); // two unsigned rows
  expect(owns(`${dir}/plain.md`, null, 'default')).toBe(true);
});
