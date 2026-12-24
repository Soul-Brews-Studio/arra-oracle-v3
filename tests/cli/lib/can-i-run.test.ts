/** Where the program cannot run it says one line with what to type, before it loads anything that would fail with a stack. */
import { describe, expect, test } from 'bun:test';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { whyNot } from '../../../cli/src/lib/can-i-run.ts';
import pkg from '../../../package.json';

const env = { HOME: '/home/ann' };

describe('the version of Bun', () => {
  test('the oldest one that will do is the one package.json names', () => {
    const [, oldest] = /^>=(\d+\.\d+)\.0$/.exec(pkg.engines.bun)!, [major, minor] = oldest!.split('.').map(Number) as [number, number];
    const before = `${major}.${minor - 1}.45`;
    expect(whyNot({ env, version: `${oldest}.0` })).toBeNull();
    expect(whyNot({ env, version: before })).toBe(`arra needs Bun ${oldest} or a newer one, and this is ${before}. Type: bun upgrade`);
  });
  test.each(['0.8.1', '1.0.0', '1.1.38'])('%s is too old', (version) => expect(whyNot({ env, version })).toContain('Type: bun upgrade'));
  test.each(['1.2.0', '1.3.14', '1.4.4', '1.10.0', '2.0.0'])('%s will do', (version) => expect(whyNot({ env, version })).toBeNull());
});

test('without a home every command says so, and how to name one', async () => {
  const here = ownArra('no-home');
  for (const words of [[], ['help'], ['--version'], ['list'], ['mcp']]) {
    const { code, out, err } = await here.arra(words, { env: { HOME: '' } });
    expect([words, code, out]).toEqual([words, 1, '']);
    expect(err).toMatch(/^HOME is not set here, so I do not know where your files lie\. Type: export HOME=\/\S+\n$/);
  }
});

test('in a folder that was deleted it goes on from the home', async () => {
  const here = ownArra('gone-folder'), gone = path.join(here.home, 'gone');
  await here.arra(['remember', 'The well is dry.']);
  const run = Bun.spawnSync(['bash', '-c', `mkdir "$1" && cd "$1" && rmdir "$1" && exec "$2" "$3" "how is the well"`, '_', gone, process.execPath,
    path.resolve(import.meta.dir, '../../../cli/src/cli.ts')], { env: here.environment() });
  expect(run.stdout.toString()).toContain('The well is dry.');
  expect(run.exitCode).toBe(0);
});
