/** What cannot be tried on every machine: macOS that lets nobody into a folder, a place of somebody else, a setting of the shell that is wrong. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { wentWrong } from '@/own/trouble.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const home = tempDir('trouble-of-a-place-'), before = process.env.HOME;
beforeAll(() => { process.env.HOME = home; });
afterAll(() => { process.env.HOME = before; });

test.skipIf(process.platform !== 'darwin')('macOS asked, and the person said no: no chmod helps, and the place in the settings is named', () => {
  const place = path.join(home, 'Documents');
  fs.mkdirSync(place);
  expect(wentWrong(Object.assign(new Error(`EPERM: operation not permitted, scandir '${place}'`), { code: 'EPERM', path: place }))).toEqual([
    'macOS does not let me into ~/Documents.', 'To let me: System Settings, Privacy & Security, Files and Folders, and there the terminal you type in.']);
});

test('a place of somebody else is no line to type', () => {
  const [first, second] = wentWrong(Object.assign(new Error("EACCES: permission denied, mkdir '/arra'"), { code: 'EACCES', path: '/arra' }));
  expect(first).toBe('I may not write in /.');
  expect(second).toMatch(/^(?:It belongs to somebody else|Its disk can only be read)\.$/);
});

test('a setting of the shell that is wrong is named, each on a line', () => {
  const said = 'Invalid configuration:\n - ORACLE_PORT must be a positive integer; received "abc".\n - PORT must be ...';
  expect(wentWrong(Object.assign(new Error(said), { name: 'ConfigValidationError' }))).toEqual([
    'A setting in this shell is wrong, so I did not begin:', '- ORACLE_PORT must be a positive integer; received "abc".', '- PORT must be ...']);
});
