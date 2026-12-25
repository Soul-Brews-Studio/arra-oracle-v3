/** `arra help` is about the own arra; `arra --help` is the list of the older commands as it was, with one line above it; `arra --version` is the version. */
import { expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import pkg from '../../../package.json';

const here = ownArra('help');

test('arra help names every word, before there is an arra and after', async () => {
  const before = await here.arra(['help']);
  const words = ['~/notes', '"where', 'remember', 'forget that', 'forget ~/notes', 'again', 'pack', 'friend'];
  expect(words.filter((word) => !before.out.includes(`\n   arra ${word}`))).toEqual([]);
  expect(before.out).toContain('Also: จำไว้ว่า ...');
  expect(before.out).toEndWith('The older commands, for a server and for programs: arra --help\n');
  expect(before.code).toBe(0);
  await here.arra(['remember', 'The well is dry.']);
  expect(await here.arra(['help'])).toEqual(before);
});

test.each(['help', 'ช่วยด้วย', 'วิธีใช้', 'help again', 'remember --help'])('arra %s is the same page', async (words) => {
  expect((await here.arra(words.split(' '))).out).toStartWith('   arra                       what I know; then ask me, line by line\n');
});

test.each(['--help', '-h'])('arra %s keeps its list and begins with one line about the own arra', async (flag) => {
  const { code, out } = await here.arra([flag]), lines = out.split('\n');
  expect(lines.slice(0, 3)).toEqual(['Notes of your own, kept and asked without a server: arra help', '', 'loaded 25 plugins (25 bundled)']);
  expect(lines[3]).toBe(`arra-cli v${pkg.version} — ARRA Oracle V3 CLI`);
  for (const command of ['init', 'search', 'learn', 'list', 'mcp', 'serve']) expect(out).toMatch(new RegExp(`^  ${command} `, 'm'));
  expect(code).toBe(0);
});

test('arra --version', async () => expect(await here.arra(['--version'])).toEqual({ code: 0, out: `arra-cli v${pkg.version}\n`, err: '' }));
