/**
 * A machine that has an arra already, and none of your own yet, does not notice that there is one to be had: what was typed there before is answered as before,
 * also an unknown word, and one that happens to be a folder. New are `arra help`, a line above `arra --help`, a place, a packed file and our own words.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { standInServer } from '@tests/_support/stand-in-server.ts';

const server = standInServer(), LOADED = 'loaded 25 plugins (25 bundled)\n';
afterAll(server.stop);
const plain = (text: string) => text.replace(/\x1b\[\d+m/g, '');

const onlyServer = ownArra('only-server', { liveServer: server.url }); // its data lies where nobody can guess
const onlyFolder = ownArra('only-folder'); // its server is stopped
onlyFolder.put('.arra-oracle-v2/oracle.db', 'the index of the arra this machine had\n');

describe.each([['a server at the usual port', onlyServer], ['the older data folder', onlyFolder]])('what shows it is %s', (_what, here) => {
  here.put('src/a.md', 'x\n');
  here.put('package.json', '{}\n');

  const UNKNOWN = ['serch key', 'where is the key', 'frobnicate', 'src', 'package.json', 'forget that', 'again', 'pack', '--foo'];
  test.each(UNKNOWN)('arra %s is an unknown command', async (line) => {
    const { code, out, err } = await here.arra(line.split(' '));
    const refused = `✗ unknown command: ${line.split(' ')[0]}\n  run 'arra-cli --help' to see available commands\n`;
    expect([code, out, plain(err)]).toEqual([1, LOADED, refused]);
  });

  test('arra alone prints the list it always printed; arra --help has one line above it', async () => {
    const bare = await here.arra([]), help = await here.arra(['--help']);
    expect(bare.out).toStartWith(`${LOADED}arra-cli v`);
    expect(bare.out).toContain('Usage: arra-cli <command> [args...]');
    expect(help).toEqual({ ...bare, out: `Notes of your own, kept and asked without a server: arra help\n\n${bare.out}` });
    expect(bare.code).toBe(0);
  });

  test('nothing was made, and a server was asked for nothing but whether it is there', async () => {
    expect(fs.readdirSync(here.home).filter((name) => /^arra/.test(name))).toEqual([]);
    expect([...new Set(server.asked())].filter((line) => line !== 'GET localhost:47778/api/v1/ping')).toEqual([]);
    expect(here.refused()).toEqual([]);
  });

  test('that line is true: arra help says how to begin, and beginning leaves the other one alone', async () => {
    expect((await here.arra(['help'])).out).toContain('   arra remember "..."');
    const { code, out } = await here.arra(['remember', 'The well is dry.']);
    expect(out).toMatch(/^I live in ~\/arra: .*\n\(This machine has another arra, .* It stays as it is, and so do the older commands\.\)\nKept\.\n/);
    expect(code).toBe(0);
  });
});
