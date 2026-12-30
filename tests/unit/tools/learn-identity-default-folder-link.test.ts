// A learning with a chosen id and no file of its own (host.documents.learn): its file is `<id>.md` in the server's own
// ψ/memory/learnings, whatever that folder is, a link included. A file the caller names is still judged by where it is.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-identity-link-');
const repo = path.join(root, 'repo');
const moved = path.join(root, 'moved-learnings');
fs.mkdirSync(path.join(repo, 'ψ', 'memory'), { recursive: true });
fs.mkdirSync(moved);
fs.symlinkSync(moved, path.join(repo, 'ψ', 'memory', 'learnings'));
process.env.ORACLE_REPO_ROOT = repo;
const { resolveLearnIdentity } = await import('@/tools/learn-identity.ts');
const none = () => false;

test('a chosen id alone gets its file in the linked default folder', () => {
  expect(resolveLearnIdentity({ id: 'session-summary_s1' }, () => 'unused', none)).toMatchObject({
    id: 'session-summary_s1', sourceFileRel: 'ψ/memory/learnings/session-summary_s1.md', filePath: path.join(repo, 'ψ/memory/learnings/session-summary_s1.md'),
  });
});

test('a file the caller names inside the linked folder is refused', () => {
  expect(() => resolveLearnIdentity({ sourceFile: 'ψ/memory/learnings/named.md' }, () => 'fresh', none)).toThrow('Invalid learning sourceFile');
  expect(fs.readdirSync(moved)).toEqual([]);
});
