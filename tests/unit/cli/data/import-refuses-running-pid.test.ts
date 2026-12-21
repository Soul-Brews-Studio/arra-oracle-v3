import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a pid file in the target naming a running process is refused', async () => {
  const { out, to } = await exported('pid');
  fs.mkdirSync(to);
  fs.writeFileSync(path.join(to, 'server.pid'), `${process.pid}\n`);
  expect(() => runImport({ exportDir: out, to })).toThrow(/is running/);
});
