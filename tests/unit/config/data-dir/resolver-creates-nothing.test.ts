import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { liveDataDirNames, realLiveDataDirs, resolveDataDir } from '@/config/data-dir.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('resolving makes no file or directory', () => {
  const home = tempDir('data-dir-nothing-');
  const dir = resolveDataDir({ env: {}, home }).dir;
  resolveDataDir({ env: { ORACLE_DATA_DIR: path.join(home, 'x') }, home });
  liveDataDirNames();
  realLiveDataDirs();
  expect(fs.readdirSync(home)).toEqual([]);
  expect(fs.existsSync(dir)).toBe(false);
});

test('the live names are v2 then v3, joined to the real home', () => {
  expect(liveDataDirNames()).toEqual(['.arra-oracle-v2', '.arra-oracle-v3']);
  expect(realLiveDataDirs().map((d) => path.basename(d))).toEqual(liveDataDirNames());
});
