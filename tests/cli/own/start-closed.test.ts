/** Where it may not write or read, it says where in two short lines, and the line to type opens it. (As root everything is open: nothing to see then.) */
import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

const opened: string[] = [];
afterAll(() => { for (const place of opened) spawnSync('chmod', ['-R', 'u+rwX', place]); });

/** Nothing is done, two lines say why and what to type, and that is typed. */
async function saysHowToOpen(here: OwnArra, words: string[], where: string, line: string): Promise<void> {
  const { code, err } = await here.arra(words);
  expect([words, code, err]).toEqual([words, 1, `${where}\n   To let me: ${line}\n`]);
}

describe.skipIf(process.getuid?.() === 0)('a place that is closed', () => {
  test('a home that can only be read: that one folder is to be opened, and not all that is in it', async () => {
    const here = ownArra('closed-home');
    here.put('notes/a.md', 'The well is dry.\n');
    fs.writeFileSync(path.join(here.home, '.refused'), '');
    fs.chmodSync(here.home, 0o555);
    opened.push(here.home);
    for (const words of [[], ['notes'], ['how is the well'], ['remember', 'x'], ['pack', 'notes'], ['mcp', '~/arra']]) {
      await saysHowToOpen(here, words, 'I may not write in ~.', 'chmod u+rwx ~');
    }
    expect((await here.arra(['help'])).code).toBe(0);
    await here.type('chmod u+rwx ~');
    expect((await here.arra(['notes'])).code).toBe(0);
  }, 30_000);

  test('an own arra that can only be read, with all that is in it', async () => {
    const here = ownArra('closed-arra');
    await here.arra(['remember', 'The well is dry.']);
    opened.push(here.root);
    spawnSync('chmod', ['-R', 'a-w', here.root]);
    await saysHowToOpen(here, ['how is the well'], 'I may not write in ~/arra.', 'chmod -R u+rwX ~/arra');
    await here.type('chmod -R u+rwX ~/arra');
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);

  test('its settings alone, that nobody may read', async () => {
    const here = ownArra('closed-settings'), settings = path.join(here.root, '.arra/arra.json');
    await here.arra(['remember', 'The well is dry.']);
    fs.chmodSync(settings, 0o000);
    for (const words of [[], ['how is the well'], ['list']]) await saysHowToOpen(here, words, 'I may not read ~/arra.', 'chmod -R u+rwX ~/arra');
    await here.type('chmod -R u+rwX ~/arra');
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);

  test('a folder of notes nobody may look into is named, and is read when it has been opened', async () => {
    const here = ownArra('closed-notes'), folder = path.dirname(here.put('notes/a.md', 'The well is dry.\n'));
    fs.chmodSync(folder, 0o000);
    opened.push(folder);
    const { code, out, err } = await here.arra(['notes']);
    expect(`${out}${err}`).toMatch(/I may not (?:read|open) ~\/notes\./);
    expect(code).toBe(1);
    await here.type('chmod u+rx ~/notes');
    expect((await here.arra(['notes'])).code).toBe(0);
    expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  }, 30_000);
});
