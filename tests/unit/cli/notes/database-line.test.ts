// #3456: every run says first which database it works on and where that path came from; --apply needs --data-dir typed.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { notes, seedNote, world } from './_kit.ts';

const REPO = path.resolve(import.meta.dir, '../../../..');
const cli = (w: ReturnType<typeof world>, env: Record<string, string>, ...args: string[]) => {
  const ran = Bun.spawnSync([process.execPath, 'src/cli/index.ts', 'notes', ...args], { cwd: REPO, env: { ...process.env, NODE_ENV: '', HOME: w.home, ORACLE_DATA_DIR: '', ORACLE_DB_PATH: '', DATABASE_URL: '', ...env } });
  return { code: ran.exitCode, out: ran.stdout.toString().split('\n').filter(Boolean), err: ran.stderr.toString() };
};

test('the first line is the real path of the database that is read, and its source', () => {
  const w = world((s) => seedNote(s, 'a'));
  const link = path.join(w.root, 'link');
  fs.symlinkSync(w.dir, link);
  const real = fs.realpathSync(w.dbPath);
  for (const [env, args, from] of [
    [{}, ['--data-dir', link], '--data-dir'],
    [{ ORACLE_DATA_DIR: link }, [], 'ORACLE_DATA_DIR'],
    [{ ORACLE_DB_PATH: w.dbPath }, [], 'ORACLE_DB_PATH'],
    [{ DATABASE_URL: `file:${w.dbPath}` }, [], 'DATABASE_URL'],
  ] as const) {
    for (const command of ['clean', 'reclaim']) {
      const { code, out } = cli(w, env, command, ...args);
      expect([from, command, code, out[0]]).toEqual([from, command, 0, `database: ${real} (from ${from})`]);
    }
  }
  fs.mkdirSync(path.join(w.home, '.arra-oracle-v2'), { recursive: true });
  fs.copyFileSync(w.dbPath, path.join(w.home, '.arra-oracle-v2', 'oracle.db'));
  expect(cli(w, {}, 'clean').out[0]).toBe(`database: ${fs.realpathSync(path.join(w.home, '.arra-oracle-v2', 'oracle.db'))} (from the default data dir)`);
});

test('--apply without --data-dir is refused and names the database it would have used', () => {
  const w = world((s) => seedNote(s, 'a'));
  w.takeBackup();
  for (const args of [['empty-space', '--space', 'default', '--confirm', 'default', '--backup', w.backup], ['reclaim'], ['restore', '--from', w.backup]]) {
    const { code, out, err } = cli(w, { ORACLE_DATA_DIR: w.dir }, ...args, '--apply');
    expect([args[0], code, out[0]]).toEqual([args[0], 1, `database: ${fs.realpathSync(w.dbPath)} (from ORACLE_DATA_DIR)`]);
    expect(err).toContain('--apply needs --data-dir');
  }
  expect(w.use(notes)).toEqual(['a']);
});
