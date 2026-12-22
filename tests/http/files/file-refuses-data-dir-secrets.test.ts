// GET /api/file serves notes, never the data dir's own state files. In the production layout the repo root IS the data dir
// (<dataDir>/ψ exists), so a read by path must refuse everything outside <dataDir>/ψ, state file names anywhere, and a
// symlink inside ψ that lands back in the data dir. No header, a named space and all spaces answer the same.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { askFull } from '@tests/_support/all-spaces-kit.ts';

const data = process.env.ORACLE_DATA_DIR!;
const SECRET = 'STATE-FILE-CONTENT-DO-NOT-SERVE';
const put = (rel: string, text = SECRET) => { fs.mkdirSync(path.dirname(path.join(data, rel)), { recursive: true }); fs.writeFileSync(path.join(data, rel), text); };

beforeAll(() => {
  process.env.ORACLE_REPO_ROOT = data;
  process.env.GHQ_ROOT = path.join(data, 'ghq');
  fs.mkdirSync(process.env.GHQ_ROOT, { recursive: true });
  fs.mkdirSync(path.join(data, 'ψ/memory'), { recursive: true });
  for (const rel of ['mcp-http-token', 'serve.sh', 'oracle.db.export-2026-12-21.json', 'tenants/cedar/custom-menu.json', 'plugins/p/plugin.json', 'backups/oracle.db.bak', 'ψ/memory/leftover.db']) put(rel);
  fs.symlinkSync(path.join(data, 'mcp-http-token'), path.join(data, 'ψ/memory/innocent.md'));
});

const SPACES: Array<[string, Record<string, string>]> = [['no header', {}], ['named space', { 'X-Oracle-Tenant': 'cedar' }], ['all spaces', { 'X-Oracle-Tenant': '*' }]];
const REFUSED = ['mcp-http-token', 'oracle.db', 'oracle.db-wal', 'serve.sh', 'oracle.db.export-2026-12-21.json', 'tenants/cedar/custom-menu.json', 'plugins/p/plugin.json', 'backups/oracle.db.bak', 'ψ/memory/innocent.md', 'ψ/memory/leftover.db'];

for (const [label, headers] of SPACES) {
  test(`${label}: data-dir state files, and a symlink from ψ to one, are not served`, async () => {
    for (const rel of REFUSED) {
      const res = await askFull(`/api/v1/file?path=${encodeURIComponent(rel)}`, headers);
      expect([rel, res.status >= 400 && res.status < 500]).toEqual([rel, true]);
      expect(res.text).not.toContain(SECRET);
    }
  });
}
