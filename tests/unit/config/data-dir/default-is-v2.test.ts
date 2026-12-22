// The anti-silent-switch pin (#3353): a home that already holds .arra-oracle-v3 still resolves to v2.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from '@/config/data-dir.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('a tmp HOME containing .arra-oracle-v3 still resolves to .arra-oracle-v2', () => {
  const home = tempDir('data-dir-home-');
  fs.mkdirSync(path.join(home, '.arra-oracle-v3'));
  expect(resolveDataDir({ env: {}, home })).toEqual({ dir: path.join(home, '.arra-oracle-v2'), source: 'v2-default' });
});
