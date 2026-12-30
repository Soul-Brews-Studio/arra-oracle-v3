// A read by path names the folders it serves from, and the place has to lie in one of them: the place itself, not the path as it was written. Only a plain file is a page.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { readablePlace } from '@/server/readable-path.ts';

const dir = fs.realpathSync.native(tempDir('named-folder-')), notes = path.join(dir, 'notes'), requested = 'ψ/memory/a.md';
const put = (rel: string) => { const file = path.join(dir, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'x'); return file; };
const page = put('notes/ψ/memory/a.md'), out = put('elsewhere/plain.txt'), other = put('other/ψ/memory/b.md');

test('a page is readable from a folder that holds it, and from no other', () => {
  const from = (roots: Parameters<typeof readablePlace>[1]['roots']) => readablePlace(page, { roots, requested });
  expect({ 'the notes': from([notes]), 'one of two': from([path.join(dir, 'other'), notes]), another: from([path.join(dir, 'other')]), none: from([]), 'not on the disk': from([path.join(dir, 'none')]),
    'an empty one': from(['', null, undefined]), 'the whole disk': from([path.parse(dir).root]), 'a name that only begins like it': from([path.join(dir, 'note')]) }).toEqual({
    'the notes': page, 'one of two': page, another: null, none: null, 'not on the disk': null, 'an empty one': null, 'the whole disk': null, 'a name that only begins like it': null } as never);
});

test('a link that leads out of the folders is not readable, whatever it is asked as; one that leads to a page in them is', () => {
  for (const [name, words] of [['out.md', out], ['other.md', other], ['alias.md', 'a.md']] as const) fs.symlinkSync(words, path.join(notes, 'ψ/memory', name));
  const by = (name: string, roots: string[]) => readablePlace(path.join(notes, 'ψ/memory', name), { roots, requested: `ψ/memory/${name}`, indexed: () => true });
  expect([by('out.md', [notes]), by('other.md', [notes]), by('other.md', [notes, path.join(dir, 'other')]), by('alias.md', [notes])] as unknown[]).toEqual([null, null, other, page]);
});

test('a ψ may be a link to a vault: what lies there is the folder\'s own', () => {
  const far = put('vault/memory/far.md'), root = path.join(dir, 'linked'); fs.mkdirSync(root); fs.symlinkSync(path.join(dir, 'vault'), path.join(root, 'ψ'));
  expect(readablePlace(path.join(root, 'ψ/memory/far.md'), { roots: [root], requested: 'ψ/memory/far.md' }) as unknown).toBe(far);
});

test('any ψ: the place itself has to lie in one, the words of the request are not enough', () => {
  const by = (file: string) => readablePlace(file, { roots: 'any ψ', requested: file }) as unknown;
  expect([by(page), by(other), by(path.join(notes, 'ψ/memory/out.md')), by(out)]).toEqual([page, other, null, null]);
});

test.skipIf(process.platform === 'win32')('a folder and a pipe are no page', () => {
  const pipe = path.join(notes, 'ψ/memory/pipe.md'); expect(Bun.spawnSync(['mkfifo', pipe]).exitCode).toBe(0);
  expect([readablePlace(pipe, { roots: [notes], requested: 'ψ/memory/pipe.md' }), readablePlace(path.dirname(page), { roots: [notes], requested: 'ψ/memory' })]).toEqual([null, null]);
});
