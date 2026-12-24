/** Where it may not write or read, one line says where, and the line to type opens it. (As root everything is open: nothing to see then.) */
import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

const opened: string[] = [];
afterAll(() => { for (const place of opened) spawnSync('chmod', ['-R', 'u+rwX', place]); });
/** The line that is said, typed into a shell. */
function type(here: OwnArra, line: string): void {
  spawnSync('bash', ['-c', line.replace(/^.*?To allow it: /s, '')], { env: { HOME: here.home, PATH: '/usr/bin:/bin' } });
}

describe.skipIf(process.getuid?.() === 0)('a place that is closed', () => {
  test('a home that can only be read', async () => {
    const here = ownArra('closed-home');
    here.put('notes/a.md', 'The well is dry.\n');
    fs.writeFileSync(path.join(here.home, '.refused'), '');
    fs.chmodSync(here.home, 0o555);
    opened.push(here.home);
    for (const words of [[], ['notes'], ['how is the well'], ['remember', 'x'], ['mcp', '~/arra']]) {
      const { code, err } = await here.arra(words);
      expect([words, code, err]).toEqual([words, 1, 'I may not write in ~, and I need to. Your notes are not touched.\n   To allow it: chmod u+rwx ~\n']);
    }
    expect((await here.arra(['help'])).code).toBe(0);
    type(here, 'To allow it: chmod u+rwx ~');
    expect((await here.arra(['notes'])).code).toBe(0);
  }, 30_000);

  test('an own arra that can only be read, with all that is in it', async () => {
    const here = ownArra('closed-arra');
    await here.arra(['remember', 'The well is dry.']);
    opened.push(here.root);
    spawnSync('chmod', ['-R', 'a-w', here.root]);
    const { code, err } = await here.arra(['how is the well']);
    expect([code, err]).toEqual([1, 'I may not write in ~/arra/.arra, and I need to. Your notes are not touched.\n   To allow it: chmod -R u+rwX ~/arra\n']);
    type(here, err);
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);

  test('a folder of notes nobody may look into: only reading is asked for', async () => {
    const here = ownArra('closed-notes'), folder = path.dirname(here.put('notes/a.md', 'The well is dry.\n'));
    fs.chmodSync(folder, 0o000);
    opened.push(folder);
    const { code, err } = await here.arra(['notes']);
    expect([code, err]).toEqual([1, 'I may not read ~/notes, and I need to. Your notes are not touched.\n   To allow it: chmod u+rx ~/notes\n']);
    type(here, err);
    expect((await here.arra(['notes'])).code).toBe(0);
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);
});
