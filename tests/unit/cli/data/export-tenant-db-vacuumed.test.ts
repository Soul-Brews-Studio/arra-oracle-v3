import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, sandbox } from './fixture.ts';

test('tenants/<id>/oracle.db is a db entry: rows still in its WAL are exported', () => {
  const { src, out } = sandbox('tenant-wal');
  dataDir(src);
  const file = path.join(src, 'tenants', 'acme', 'oracle.db');
  const live = new Database(file);
  live.run('PRAGMA wal_autocheckpoint = 0');
  live.run("INSERT INTO notes (body) VALUES ('only in the wal')");
  try {
    expect(fs.statSync(`${file}-wal`).size).toBeGreaterThan(0);
    const r = runExport({ outDir: out, from: src });
    expect(r.manifest!.files.find((f) => f.path === 'tenants/acme/oracle.db')).toMatchObject({ kind: 'db', rows: { notes: 2 } });
    expect(fs.existsSync(path.join(out, 'tenants/acme/oracle.db-wal'))).toBe(false);
  } finally { live.close(); }
});
