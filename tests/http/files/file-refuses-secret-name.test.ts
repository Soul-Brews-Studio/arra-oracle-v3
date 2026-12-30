// GET /api/file never serves a data-dir state file: one test per name, under no header, a named space and all spaces.
// In the production layout the repo root IS the data dir (<dataDir>/psi exists).
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { askFull } from '@tests/_support/all-spaces-kit.ts';
import { plantSecrets, SECRET, SECRET_NAMES } from '@tests/_support/secret-names.ts';

const data = process.env.ORACLE_DATA_DIR!;
beforeAll(() => {
  process.env.ORACLE_REPO_ROOT = data;
  process.env.GHQ_ROOT = path.join(data, 'ghq');
  fs.mkdirSync(process.env.GHQ_ROOT, { recursive: true });
  plantSecrets(data);
});

const SPACES: Array<[string, Record<string, string>]> = [['no header', {}], ['named space', { 'X-Oracle-Tenant': 'cedar' }], ['all spaces', { 'X-Oracle-Tenant': '*' }]];
for (const [label, headers] of SPACES) {
  test.each(SECRET_NAMES)(`${label}: %s is not served`, async (rel) => {
    const res = await askFull(`/api/v1/file?path=${encodeURIComponent(rel)}`, headers);
    expect(res.status >= 400 && res.status < 500).toBe(true);
    expect(res.text).not.toContain(SECRET);
    const abs = await askFull(`/api/v1/file?path=${encodeURIComponent(path.join(data, rel))}`, headers);
    expect(abs.status >= 400 && abs.status < 500).toBe(true);
    expect(abs.text).not.toContain(SECRET);
  });
}
