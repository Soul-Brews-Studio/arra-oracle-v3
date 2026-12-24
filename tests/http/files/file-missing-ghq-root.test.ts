// GET /api/file with a ghq root folder that does not exist: it is just not a root. The other places are still tried, else 404,
// and no error body names a path of the machine.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { askFull } from '@tests/_support/all-spaces-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const repo = fs.realpathSync(tempDir('arra-file-root-'));
const gone = path.join(repo, '..', `${path.basename(repo)}-no-ghq`);
const note = 'ψ/memory/learnings/made-up-root-note.md';
const ask = (file: string, project?: string) => askFull(`/api/v1/file?path=${encodeURIComponent(file)}${project ? `&project=${encodeURIComponent(project)}` : ''}`, {});

beforeAll(() => {
  process.env.ORACLE_REPO_ROOT = repo;
  process.env.GHQ_ROOT = gone;
  fs.mkdirSync(path.dirname(path.join(repo, note)), { recursive: true });
  fs.writeFileSync(path.join(repo, note), 'made-up note');
});

test('a note of the repo root is served, with a project too', async () => {
  for (const project of [undefined, 'github.com/made-up/project']) {
    expect(await ask(note, project)).toMatchObject({ status: 200, text: 'made-up note' });
  }
});

test('a file that is nowhere is 404, not 500', async () => {
  for (const project of [undefined, 'github.com/made-up/project']) {
    const res = await ask('ψ/memory/learnings/not-there.md', project);
    expect(res).toMatchObject({ status: 404, text: 'File not found' });
  }
});

test('a folder is no page: 404', async () => {
  const folder = 'ψ/memory/learnings/a-folder.md';
  fs.mkdirSync(path.join(repo, folder), { recursive: true });
  expect(await ask(folder)).toMatchObject({ status: 404, text: 'File not found' });
});

test.skipIf(process.getuid?.() === 0)('a page the server has no right to read: refused, and the answer names no path', async () => {
  const page = 'ψ/memory/learnings/not-ours-to-read.md';
  fs.writeFileSync(path.join(repo, page), 'made-up note'); fs.chmodSync(path.join(repo, page), 0);
  const { status, text } = await ask(page); // on macOS the look for its place is refused already, on Linux the read
  expect([{ status: 404, text: 'File not found' }, { status: 500, text: 'File could not be read' }]).toContainEqual({ status, text });
});

test('a repo root that is not there either: 404', async () => {
  process.env.ORACLE_REPO_ROOT = `${gone}-repo`;
  for (const project of [undefined, 'github.com/made-up/project']) {
    expect(await ask(note, project)).toMatchObject({ status: 404, text: 'File not found' });
  }
});
