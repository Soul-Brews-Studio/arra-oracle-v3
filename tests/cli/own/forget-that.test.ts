/** `forget that`: the note that was told or shown last, and no other. Its file is moved, never deleted, and the line that is printed brings it back. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { notesIn, toType } from '@tests/_support/own-index.ts';

const here = ownArra('forget-that'), told = () => fs.readdirSync(path.join(here.root, 'told'));
here.put('notes/well.md', 'The well is nine metres deep.\n');
const ask = (...words: string[]) => here.arra(words);

describe('forget that', () => {
  test('what was told just now goes, not what was shown before it, and typing the printed line brings it back', async () => {
    await ask('notes');
    await ask('remember', 'The boat is green.');
    expect((await ask('what', 'colour', 'is', 'the', 'boat')).out).toContain('The boat is green.');
    await ask('remember', 'The rooster is called Somsak.');
    const { code, out } = await ask('forget', 'that');
    expect(out).toStartWith('Forgotten: The rooster is called Somsak.\nTo bring it back:\n   mv -n ~/arra/.arra/put-aside/');
    expect(code).toBe(0);
    expect(told()).toHaveLength(1);
    expect((await ask('what', 'is', 'the', 'rooster', 'called')).out).not.toContain('Somsak');
    expect((await here.type(toType(out))).code).toBe(0);
    expect(told()).toHaveLength(2);
    expect((await ask('what', 'is', 'the', 'rooster', 'called')).out).toContain('The rooster is called Somsak.');
  });

  test('from a disk that does not write down when a file moved: typing the printed line brings it back as well', async () => {
    const own = ownArra('forget-stick'), onStick = { preload: path.resolve(import.meta.dir, '../../_support/no-change-time.ts') };
    const question = ['what', 'colour', 'is', 'the', 'ladder'], yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000), dir = path.join(own.root, 'told');
    await own.arra(['remember', 'The ladder is red.'], onStick);
    fs.utimesSync(path.join(dir, fs.readdirSync(dir)[0]!), yesterday, yesterday);
    await own.arra(question, onStick);
    const { out } = await own.arra(['forget', 'that'], onStick);
    expect((await own.type(toType(out))).code).toBe(0);
    expect((await own.arra(question, onStick)).out).toContain('The ladder is red.');
  });

  test('what an answer showed first goes', async () => {
    await ask('what', 'colour', 'is', 'the', 'boat');
    expect((await ask('forget', 'that')).out).toStartWith('Forgotten: The boat is green.');
    expect(notesIn(here)).toHaveLength(2);
  });

  test('typed again it takes nothing else away', async () => {
    const before = told(), { code, out } = await ask('forget', 'that');
    expect(out).toBe('You told me nothing just now, and I showed you no note. Ask for it first, then type: arra forget that\n');
    expect(code).toBe(1);
    expect(told()).toEqual(before);
  });

  test("a note of the person's own folder is theirs: it says so and does nothing", async () => {
    await ask('how', 'deep', 'is', 'the', 'well');
    const { code, out } = await ask('forget', 'that');
    expect(out).toBe('That note is a file of yours: ~/notes/well.md. Change it or move it away, and I follow.\n');
    expect(code).toBe(1);
    expect(fs.readFileSync(path.join(here.home, 'notes/well.md'), 'utf8')).toBe('The well is nine metres deep.\n');
    expect((await ask('how', 'deep', 'is', 'the', 'well')).out).toContain('nine metres');
  });

  test('a note an agent stored can be taken back too', async () => {
    here.put('arra/ψ/memory/learnings/2026-12-20_pump.md', '---\ntitle: pump\n---\n\nThe pump needs oil each May.\n');
    expect((await ask('what', 'does', 'the', 'pump', 'need')).out).toContain('The pump needs oil each May.');
    const { out } = await ask('forget', 'that');
    expect(out).toStartWith('Forgotten: The pump needs oil each May.\n');
    await here.type(toType(out));
    expect((await ask('what', 'does', 'the', 'pump', 'need')).out).toContain('The pump needs oil each May.');
  });

  test('where it lies may not be opened now: nothing is done, and typing the printed line opens it', async () => {
    await ask('remember', 'The attic is locked.');
    const dir = path.join(here.root, 'told'), before = told();
    fs.chmodSync(dir, 0);
    try {
      const { code, out, err } = await ask('forget', 'that');
      expect([code, out, err]).toEqual([1, '', 'I may not read ~/arra.\n   To let me: chmod -R u+rwX ~/arra\n']);
      expect((await here.type(err.split('To let me: ')[1]!)).code).toBe(0);
      expect(told()).toEqual(before);
    } finally { fs.chmodSync(dir, 0o700); }
    expect((await ask('forget', 'that')).out).toStartWith('Forgotten: The attic is locked.\n');
  });

  test('its file was moved away meanwhile: the words come from the index', async () => {
    await ask('remember', 'The gate code is 4711.');
    const [file] = told().filter((name) => name.includes('gate'));
    fs.renameSync(path.join(here.root, 'told', file!), path.join(here.home, 'gate.md'));
    const { out } = await ask('forget', 'that');
    expect(out).toStartWith('Forgotten: The gate code is 4711.');
    await here.type(toType(out));
    expect((await ask('what', 'is', 'the', 'gate', 'code')).out).toContain('4711');
  });
});
