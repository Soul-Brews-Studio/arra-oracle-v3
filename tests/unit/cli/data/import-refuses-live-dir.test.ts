import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('the resolved live data dir and anything inside it are refused', async () => {
  const { out, root } = await exported('live');
  const live = process.env.ORACLE_DATA_DIR!;
  expect(live).toBe(path.join(root, 'live'));
  expect(() => runImport({ exportDir: out, to: live })).toThrow(/live data dir/);
  expect(() => runImport({ exportDir: out, to: path.join(live, 'sub') })).toThrow(/live data dir/);
  expect(fs.existsSync(live)).toBe(false);
});

test('the real-home v2 dir is refused (path string only, never created)', async () => {
  const { out } = await exported('real-v2');
  const real = path.join(os.userInfo().homedir, '.arra-oracle-v2');
  expect(() => runImport({ exportDir: out, to: real, dryRun: true })).toThrow(/live data dir/);
  expect(() => runImport({ exportDir: out, to: path.join(real, 'x'), dryRun: true })).toThrow(/live data dir/);
});

test('a pid file in the target naming a running process is refused', async () => {
  const { out, to } = await exported('pid');
  fs.mkdirSync(to);
  fs.writeFileSync(path.join(to, 'server.pid'), `${process.pid}\n`);
  expect(() => runImport({ exportDir: out, to })).toThrow(/is running/);
});
