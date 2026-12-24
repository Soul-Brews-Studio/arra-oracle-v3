/** A full disk while notes from another machine are taken: said as that, and what waited is gone again. Each part says "full" in its own way. */
import { afterEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { noRoom } from '@/own/no-room.ts';
import { take } from '@/own/take.ts';
import { packFrom } from '@tests/_support/notes-on-disk.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const full = (what: string) => Object.assign(new Error(`ENOSPC: no space left on device, ${what}`), { code: 'ENOSPC' });
const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => { for (const spy of spies.splice(0)) spy.mockRestore(); });
const file = () => packFrom(path.join(tempDir('no-room-'), 'x.arra-notes'), { notes: { 'a.md': 'A.\n', 'b.md': 'B.\n', 'c.md': 'C.\n' } });

test('it is full while the notes wait: nothing was changed', async () => {
  const pack = await file(), write = fs.writeFileSync;
  spies.push(spyOn(fs, 'writeFileSync').mockImplementation(((place: string, ...rest: [string]) => {
    if (String(place).endsWith('/coming/1')) throw full('write');
    write(place, ...rest);
  }) as typeof fs.writeFileSync));
  const said = 'There is no room on this disk for the notes in that file. Make some, then type it again. Nothing was changed.';
  expect(await take(pack).catch(String)).toBe(`Error: ${said}`);
  expect(fs.existsSync(path.join(REPO_ROOT, 'from-m5'))).toBe(false);
  expect(fs.readdirSync(ORACLE_DATA_DIR)).not.toContain('coming');
});

test('it is full in the middle of the laying down: how many lie there is said, and the next time the rest comes', async () => {
  const pack = await file(), rename = fs.renameSync, laid = () => fs.readdirSync(path.join(REPO_ROOT, 'from-m5/notes')).sort();
  spies.push(spyOn(fs, 'renameSync').mockImplementation((from, to) => { if (String(to).endsWith('c.md')) throw full('rename'); rename(from, to); }));
  expect(await take(pack).catch(String)).toEndWith('Make some, then type it again. 2 notes are laid down.');
  expect(laid()).toEqual(['a.md', 'b.md']);
  spies.splice(0).forEach((spy) => spy.mockRestore());
  expect(await take(pack)).toMatchObject({ fresh: 1, same: 2 });
  expect(laid()).toEqual(['a.md', 'b.md', 'c.md']);
});

test('the index and the store of the vectors say it in their own words', () => {
  expect(noRoom(Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' }))).toBe(true);
  expect(noRoom(new Error('lance error: LanceError(IO)', { cause: new Error('No space left on device (os error 28)') }))).toBe(true);
  expect(noRoom(new Error('database is locked'))).toBe(false);
  expect(noRoom(undefined)).toBe(false);
});
