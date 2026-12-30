// The read rule gives back the place it judged, and the read opens that place and no other: a link put there after the look is not followed. A page that a
// listing of the server's own folder found is read only when it is a plain file with one name, and a folder is the server's own only when no link leads to it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { ownFolder, readJudged, readOwnPage, readablePlace } from '@/server/readable-path.ts';

const dir = fs.realpathSync.native(tempDir('readable-place-')), notes = path.join(dir, 'ψ/memory');
fs.mkdirSync(notes, { recursive: true });
const write = (rel: string, text: string) => { const file = path.join(dir, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };

test('the place of a page is the page, the place of a link is where it lands, and that is what is read', () => {
  const page = write('ψ/memory/a.md', 'the words of a'), alias = path.join(notes, 'alias.md');
  fs.symlinkSync('a.md', alias);
  for (const [asked, rel] of [[page, 'ψ/memory/a.md'], [alias, 'ψ/memory/alias.md']] as const) {
    const place = readablePlace(asked, { roots: [dir], requested: rel });
    expect([rel, place, place && readJudged(place)]).toEqual([rel, page, 'the words of a']);
  }
  expect(readablePlace(path.join(notes, 'missing.md'), { roots: [dir], requested: 'ψ/memory/missing.md' })).toBeNull();
});

test('a link put at a judged place after the look is not followed', () => {
  const page = write('ψ/memory/b.md', 'the words of b'), other = write('elsewhere/secret.txt', 'other words');
  const place = readablePlace(page, { roots: [dir], requested: 'ψ/memory/b.md' })!;
  fs.unlinkSync(page); fs.symlinkSync(other, page);
  expect(fs.readFileSync(page, 'utf-8')).toBe('other words'); // a plain read follows it
  expect(() => readJudged(place)).toThrow();
});

test('a page of a listed folder is a plain file with one name: a link and a second name of another file are not opened', () => {
  const page = write('ψ/inbox/handoff/2026-12-01_09-00_a.md', 'hands over'), other = write('elsewhere/other.txt', 'other words'), inbox = path.dirname(page);
  fs.symlinkSync(other, path.join(inbox, 'link.md')); fs.symlinkSync('2026-12-01_09-00_a.md', path.join(inbox, 'alias.md')); fs.symlinkSync('nowhere.md', path.join(inbox, 'broken.md'));
  fs.linkSync(other, path.join(inbox, 'second-name.md')); fs.mkdirSync(path.join(inbox, 'folder.md'));
  expect(Object.fromEntries(fs.readdirSync(inbox).sort().map((name) => [name, readOwnPage(path.join(inbox, name))]))).toEqual({
    '2026-12-01_09-00_a.md': 'hands over', 'alias.md': null, 'broken.md': null, 'folder.md': null, 'link.md': null, 'second-name.md': null,
  });
  expect(readOwnPage(path.join(inbox, 'not-there.md'))).toBeNull();
});

test('a folder is the server\'s own when no part of the way down to it is a link; the root itself may be one', () => {
  const psi = path.join(dir, 'ψ'), elsewhere = path.join(dir, 'elsewhere/handoff');
  fs.mkdirSync(elsewhere, { recursive: true }); fs.mkdirSync(path.join(psi, 'inbox/handoff'), { recursive: true }); fs.mkdirSync(path.join(psi, 'linked'), { recursive: true });
  fs.symlinkSync(elsewhere, path.join(psi, 'linked/handoff')); fs.symlinkSync(path.join(psi, 'inbox'), path.join(psi, 'inbox2')); fs.symlinkSync(psi, path.join(dir, 'psi-link'));
  expect({
    own: ownFolder(psi, path.join(psi, 'inbox/handoff')), itself: ownFolder(psi, psi), 'through a link to the root': ownFolder(path.join(dir, 'psi-link'), path.join(dir, 'psi-link/inbox/handoff')),
    'the folder is a link': ownFolder(psi, path.join(psi, 'linked/handoff')), 'a link on the way': ownFolder(psi, path.join(psi, 'inbox2/handoff')),
    'not below the root': ownFolder(psi, elsewhere), 'not there': ownFolder(psi, path.join(psi, 'inbox/none')),
  }).toEqual({ own: true, itself: true, 'through a link to the root': true, 'the folder is a link': false, 'a link on the way': false, 'not below the root': false, 'not there': false });
});
