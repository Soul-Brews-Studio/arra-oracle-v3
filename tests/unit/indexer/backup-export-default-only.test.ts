/** The JSON/CSV export holds the default space only, so a private space's notes stay out of it (#3374). */
import { expect, test } from 'bun:test';
import fs from 'fs';
import { backupDatabase } from '@/indexer/backup.ts';
import { makeDb, makeDir } from './backup-harness.ts';

test('no header: the export has the default notes and no relic content', () => {
  const { dir, dbPath, cleanup } = makeDir();
  try {
    const { sqlite, config } = makeDb(dbPath);
    sqlite.exec(`
      UPDATE oracle_documents SET tenant_id = 'default';
      INSERT INTO oracle_documents VALUES ('r1', 'memory', 'relic.md', '[]', 'p', 'relic');
      INSERT INTO oracle_fts_content VALUES (2, 'r1', 'RELIC-SECRET-NOTE', '[]');
    `);
    backupDatabase(sqlite, config);
    const json = fs.readdirSync(dir).find((name) => name.includes('.export-') && name.endsWith('.json'))!;
    const text = fs.readFileSync(`${dir}/${json}`, 'utf8');
    expect(text).toContain('hello');
    expect(text).not.toContain('RELIC-SECRET-NOTE');
    expect(JSON.parse(text).count).toBe(1);
    const csv = fs.readFileSync(`${dir}/${fs.readdirSync(dir).find((name) => name.endsWith('.csv'))!}`, 'utf8');
    expect(csv).not.toContain('RELIC-SECRET-NOTE');
    sqlite.close();
  } finally { cleanup(); }
});
