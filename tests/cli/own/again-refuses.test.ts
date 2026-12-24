/** `arra again` looks before it touches anything. Whatever is in the way is said in one line, and the index is the same file as before, to the byte. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra, type Said } from '@tests/_support/own-arra-kit.ts';
import { dataDir, goBack, indexFile, notesIn, whileOpen } from '@tests/_support/own-index.ts';

async function withNotes(name: string, folder = 'notes'): Promise<OwnArra> {
  const own = ownArra(name);
  for (let n = 1; n <= 4; n++) own.put(`${folder}/duck${n}.md`, `Duck ${n} lays ${n * 3} eggs.\n`);
  await own.arra([folder]);
  await own.arra(['remember', 'The spare key is with Muai.']);
  return own;
}
/** Runs it, and sees to it that nothing of the index changed and nothing was left lying there. */
async function refused(own: OwnArra, run = () => own.arra(['again'])): Promise<string> {
  const notes = notesIn(own), index = fs.statSync(indexFile(own)), { code, out }: Said = await run();
  expect(out).toMatch(/^I changed nothing\. [^\n]+\n$/);
  expect(code).toBe(1);
  expect(notesIn(own)).toEqual(notes);
  expect(fs.statSync(indexFile(own)).ino).toBe(index.ino);
  expect(fs.readdirSync(dataDir(own)).filter((name) => /^(?:new-|before$|again\.lock$)/.test(name))).toEqual([]);
  return out.slice('I changed nothing. '.length).trim();
}

describe('again changes nothing', () => {
  test('while another program has the index open, for `again` and for `again --back`', async () => {
    const own = await withNotes('refuse-open'), why = new RegExp(`^My index is open in \\S+ \\(process ${process.pid}\\)\\. Quit it, and type this again\\.$`);
    expect(await whileOpen(own, () => refused(own))).toMatch(why);
    expect(await whileOpen(own, () => refused(own, () => goBack(own)))).toMatch(why);
    expect((await own.arra(['again'])).code).toBe(0);
  }, 30_000);

  test('while another start-over is at work', async () => {
    const own = await withNotes('refuse-two'), lock = path.join(dataDir(own), 'again.lock'), workspace = path.join(dataDir(own), `new-${process.pid}`);
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid }));
    fs.mkdirSync(workspace);
    const { code, out } = await own.arra(['again']);
    expect(out).toBe('I changed nothing. Another start-over is at work just now.\n');
    expect(code).toBe(1);
    expect(fs.existsSync(workspace)).toBe(true); // it is needed there, and no leftover
    fs.rmdirSync(workspace);
    fs.writeFileSync(lock, JSON.stringify({ pid: 2 ** 30 })); // one that was killed: nobody has this number
    expect((await own.arra(['again'])).code).toBe(0);
  });

  test('when more than half of the files are not there, and the printed line is for whom they are gone for good', async () => {
    const own = await withNotes('refuse-disk', 'stick');
    fs.renameSync(path.join(own.home, 'stick'), path.join(own.home, 'unplugged'));
    const why = await refused(own);
    expect(why).toBe('4 of 5 note files are not there now, all of them in ~/stick. Is a disk not connected? '
      + 'If they are gone for good, type: arra forget ~/stick');
    expect((await own.type(why.split('type: ')[1]!)).code).toBe(0);
    expect((await own.arra(['again'])).out).toStartWith('I read your files again and made a new index: 1 note, 1 before');
  });

  test('when the folder is there and most of its files are not: the printed line reads what is left', async () => {
    const own = await withNotes('refuse-half');
    for (const n of [1, 2, 3]) fs.renameSync(path.join(own.home, `notes/duck${n}.md`), path.join(own.home, `duck${n}.md`));
    const why = await refused(own);
    expect(why).toEndWith('If they are gone for good, type: arra forget ~/notes && arra ~/notes');
    expect((await own.type(why.split('type: ')[1]!)).code).toBe(0);
    expect(notesIn(own)).toHaveLength(2);
    expect((await own.arra(['again'])).code).toBe(0);
  });

  test('when there is less room than the work needs', async () => {
    const own = await withNotes('refuse-room'), onSmallDisk = { preload: path.resolve(import.meta.dir, '../../_support/small-disk.ts') };
    const why = await refused(own, () => own.arra(['again'], onSmallDisk));
    expect(why).toMatch(/^This needs 2\d MB of room on the disk, and 8 MB are free\. Make room, and type this again\.$/);
    await own.arra(['again']); // from here on there is an index of before, which takes room too
    expect((await own.arra(['again'], onSmallDisk)).out)
      .toMatch(/8 MB are free\. The indexes of before take \d MB in ~\/arra\/\.arra\/before: move away what you do not need, and type this again\.\n$/);
  });

  test('when a note would be missing in the new index, though its file is there', async () => {
    const own = await withNotes('refuse-missing'), file = path.join(own.home, 'notes/duck2.md');
    fs.chmodSync(file, 0o000);
    const why = await refused(own);
    expect(why).toBe('1 of 5 notes would be missing in the new index: I may not read ~/notes/duck2.md. To let me: chmod -R u+rX ~/notes');
    expect((await own.type(why.split('To let me: ')[1]!)).code).toBe(0);
    expect((await own.arra(['again'])).code).toBe(0);
  });

  test('when a private space is not named', async () => {
    const own = await withNotes('refuse-private');
    fs.mkdirSync(path.join(own.root, 'ψ/tenants/hers'), { recursive: true });
    fs.writeFileSync(path.join(own.root, 'ψ/tenants/hers/.gitignore'), '*\n');
    expect(await refused(own)).toStartWith('Some of my notes belong to a private space, and this shell does not say which spaces are private.');
    expect((await own.arra(['again'], { env: { ORACLE_PRIVATE_SPACES: 'hers' } })).code).toBe(0);
  });

  test('two typed at once: one does it, the other says so', async () => {
    const own = await withNotes('refuse-at-once'), said = await Promise.all([own.arra(['again']), own.arra(['again'])]);
    expect(said.map((one) => one.code).sort()).toEqual([0, 1]);
    expect(said.find((one) => one.code === 1)!.out).toStartWith('I changed nothing. Another ');
    expect(notesIn(own)).toHaveLength(5);
  });
});
