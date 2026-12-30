import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { main, parseDuplicatesArgs } from '@/indexer/duplicates-cli.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('the command: --backfill, --mark and --undo each do their part, and --dry-run writes nothing', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const db = new Database(sb.dbPath);
  db.run('DELETE FROM oracle_text_fingerprint');
  db.run('UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL');
  const count = (q: string) => (db.query(q).get() as { n: number }).n;
  const run = (...args: string[]) => { const lines: string[] = []; expect(main(args, (l) => lines.push(l), sb.dbPath)).toBe(0); return lines.join('\n'); };

  expect(run('--backfill', '--dry-run')).toContain('dry run, nothing written');
  expect(count('SELECT COUNT(*) AS n FROM oracle_text_fingerprint')).toBe(0);
  expect(run('--backfill')).toMatch(/fingerprints written/);
  expect(count('SELECT COUNT(*) AS n FROM oracle_text_fingerprint')).toBe(count('SELECT COUNT(*) AS n FROM oracle_documents'));

  expect(run('--mark', '--dry-run')).toContain('copies that would be marked: 1 in 1 group(s)');
  expect(count('SELECT COUNT(*) AS n FROM oracle_documents WHERE superseded_by IS NOT NULL')).toBe(0);
  expect(run('--mark')).toContain('marked: 1, skipped: 0');
  expect(documents(sb, "superseded_reason IS NOT NULL").map((r) => r.superseded_reason)).toEqual([DUP_REASON]);

  expect(run('--undo', '--dry-run')).toContain('that would be cleared: 1');
  expect(documents(sb, "superseded_reason IS NOT NULL")).toHaveLength(1);
  expect(run('--undo')).toContain('cleared: 1');
  expect(documents(sb, "superseded_reason IS NOT NULL")).toHaveLength(0);
  db.close();

  expect(() => parseDuplicatesArgs([])).toThrow('say what to do');
  expect(() => parseDuplicatesArgs(['--undo', '--mark'])).toThrow('cannot be combined');
  expect(() => parseDuplicatesArgs(['--batch', '0', '--mark'])).toThrow('--batch');
  expect(() => parseDuplicatesArgs(['--force'])).toThrow('unknown option');
}, 60_000);
