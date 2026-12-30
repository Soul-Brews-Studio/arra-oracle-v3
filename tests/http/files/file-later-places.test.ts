// GET /api/file looks in three places: the project's checkout, the notes root, the vault. Each of them serves a page that lies in one of the three, and nothing else:
// a link below a ψ is followed, and what it leads to has to lie there too. The folders are given by their real path, as a server has them. Made-up store, made-up words.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { askFull, dbMod } from '@tests/_support/all-spaces-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const base = fs.realpathSync.native(tempDir('file-places-')), notes = path.join(base, 'notes'), ghq = path.join(base, 'ghq'), vault = path.join(ghq, 'github.com/ann/notes'), bin = path.join(base, 'bin');
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const link = (at: string, words: string) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(words, at); };
const FOREIGN = 'github.com/acme/none'; // a project that has no such file here
let back = () => {};
beforeAll(() => {
  put(path.join(bin, 'ghq'), `#!/bin/sh\necho "${ghq}"\n`); fs.chmodSync(path.join(bin, 'ghq'), 0o755); // `ghq root` and `ghq root --all`, also on a machine that has no ghq
  back = setEnv({ ORACLE_REPO_ROOT: notes, GHQ_ROOT: ghq, PATH: `${bin}:${process.env.PATH}` });
  put(path.join(base, 'elsewhere/plain.txt'), 'WORDS FROM ELSEWHERE'); put(path.join(base, 'elsewhere/folder/page.md'), 'WORDS FROM ELSEWHERE');
  for (const [root, name] of [[notes, 'notes'], [vault, 'vault']] as const) {
    put(path.join(root, `ψ/memory/${name}-page.md`), `a page of the ${name}`);
    link(path.join(root, `ψ/memory/${name}-alias.md`), `${name}-page.md`);
    link(path.join(root, `ψ/memory/${name}-out.md`), path.join(base, 'elsewhere/plain.txt'));
    link(path.join(root, `ψ/memory/${name}-far`), path.join(base, 'elsewhere/folder'));
  }
  dbMod.setSetting('vault_repo', 'ann/notes');
});
afterAll(() => { dbMod.setSetting('vault_repo', ''); back(); });

const get = (rel: string, project?: string) => askFull(`/api/v1/file?path=${encodeURIComponent(rel)}${project ? `&project=${encodeURIComponent(project)}` : ''}`);
const PLACES = { 'the notes root, asked with a project': ['notes', FOREIGN], 'the vault': ['vault', undefined], 'the vault, asked with a project': ['vault', FOREIGN] } as const;
for (const [where, [name, project]] of Object.entries(PLACES)) {
  test(`${where}: a page, and a link that leads to it, are served`, async () => {
    for (const page of ['page', 'alias']) expect([page, await get(`ψ/memory/${name}-${page}.md`, project)]).toEqual([page, { status: 200, text: `a page of the ${name}` }]);
  });
  test(`${where}: what lies in none of the three places is not found, by a link and below a folder link`, async () => {
    for (const rel of [`${name}-out.md`, `${name}-far/page.md`]) {
      expect(fs.readFileSync(path.join(name === 'notes' ? notes : vault, 'ψ/memory', rel), 'utf-8')).toBe('WORDS FROM ELSEWHERE'); // the link is made right
      expect([rel, await get(`ψ/memory/${rel}`, project)]).toEqual([rel, { status: 404, text: 'File not found' }]);
    }
  });
}

test('a ψ that is itself a link to a folder elsewhere is the notes root\'s own: its pages are served', async () => {
  const root = path.join(base, 'linked'), undo = setEnv({ ORACLE_REPO_ROOT: root });
  try {
    put(path.join(base, 'far-notes/memory/far-page.md'), 'a page of a ψ that is a link'); link(path.join(root, 'ψ'), path.join(base, 'far-notes'));
    expect(await get('ψ/memory/far-page.md', FOREIGN)).toEqual({ status: 200, text: 'a page of a ψ that is a link' });
  } finally { undo(); }
});
