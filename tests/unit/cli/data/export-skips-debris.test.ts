import { expect, test } from 'bun:test';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, files, sandbox } from './fixture.ts';

test('wal, shm, backups, exports, serve.sh, pid, lock and attic are not exported; vaults need a flag', () => {
  const { src, out } = sandbox('debris');
  dataDir(src);
  runExport({ outDir: out, from: src });
  const got = files(out);
  for (const bad of ['oracle.db-wal', 'oracle.db-shm', 'oracle.db.backup-2026-12-20', 'oracle.db.export-2026-12-20.csv', 'serve.sh', 'serve.sh.bak-1', 'oracle-http.pid', 'index.lock', 'attic', 'ψ', 'all-vaults']) {
    expect(got).not.toContain(bad);
  }
  expect(got).toEqual(expect.arrayContaining(['oracle.db', 'vectors.db', 'tenants/acme/oracle.db', 'manifest.json']));
});

test('--include-vaults brings the vault trees', () => {
  const { src, out } = sandbox('vaults');
  dataDir(src);
  runExport({ outDir: out, from: src, includeVaults: true });
  expect(files(out)).toEqual(expect.arrayContaining(['ψ/vault-note.md', 'all-vaults/a.md']));
});
