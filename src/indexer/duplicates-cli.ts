/**
 * Cross-vault duplicates: fill the fingerprint table, mark the copies already in the database, or undo the marks.
 *
 *   bun src/indexer/duplicates-cli.ts --backfill [--dry-run] [--batch N]
 *   bun src/indexer/duplicates-cli.ts --mark [--dry-run]       (run --backfill first: rows without a fingerprint are not seen)
 *   bun src/indexer/duplicates-cli.ts --undo [--dry-run]       (clears exactly the marks this command and the indexer made)
 *
 * It opens the database the way the server does (pending migrations apply, 0057 creates the fingerprint table) and
 * prints counts only, never note text. --dry-run writes nothing. A database elsewhere: ORACLE_DB_PATH=<file>.
 */
import { DB_PATH } from '../config.ts';
import { createDatabase } from '../db/index.ts';
import { backfillFingerprints, countMissing } from './duplicates-backfill.ts';
import { applyMarks, countMarks, planMarks, undoMarks } from './duplicates-mark.ts';

export interface DuplicatesOptions { backfill: boolean; mark: boolean; undo: boolean; dryRun: boolean; batch?: number; help: boolean }

export function parseDuplicatesArgs(args: string[]): DuplicatesOptions {
  const o: DuplicatesOptions = { backfill: false, mark: false, undo: false, dryRun: false, help: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--backfill') o.backfill = true;
    else if (arg === '--mark') o.mark = true;
    else if (arg === '--undo') o.undo = true;
    else if (arg === '--dry-run') o.dryRun = true;
    else if (arg === '--help' || arg === '-h') o.help = true;
    else if (arg === '--batch' || arg?.startsWith('--batch=')) {
      const raw = arg === '--batch' ? args[++i] : arg.slice('--batch='.length);
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1) throw new Error('--batch requires a whole number of at least 1');
      o.batch = n;
    } else throw new Error(`unknown option: ${arg}`);
  }
  if (o.undo && (o.mark || o.backfill)) throw new Error('--undo cannot be combined with --mark or --backfill');
  if (!o.help && !o.backfill && !o.mark && !o.undo) throw new Error('say what to do: --backfill, --mark or --undo');
  return o;
}

const USAGE = 'Usage: bun src/indexer/duplicates-cli.ts (--backfill | --mark | --undo) [--dry-run] [--batch N]';

/** `dbPath` is a parameter so a test can point at a temp database; the command line uses DB_PATH (ORACLE_DB_PATH). */
export function main(argv: string[], log: (line: string) => void = console.log, dbPath: string = DB_PATH): number {
  let o: DuplicatesOptions;
  try { o = parseDuplicatesArgs(argv); } catch (error) { console.error(error instanceof Error ? error.message : String(error)); console.error(USAGE); return 1; }
  if (o.help) { log(USAGE); return 0; }
  const { sqlite } = createDatabase(dbPath);
  try {
    const dry = o.dryRun ? ' (dry run, nothing written)' : '';
    if (o.undo) {
      const n = o.dryRun ? countMarks(sqlite) : undoMarks(sqlite, { batch: o.batch });
      log(`duplicate marks ${o.dryRun ? 'that would be cleared' : 'cleared'}: ${n}${dry}`);
      return 0;
    }
    if (o.backfill) {
      const r = backfillFingerprints(sqlite, { batch: o.batch, dryRun: o.dryRun, onProgress: (n) => { if (n % 50_000 < (o.batch ?? 2000)) log(`  backfill: ${n} rows looked at`); } });
      log(o.dryRun ? `rows without a fingerprint: ${r.scanned}${dry}` : `backfill: ${r.scanned} rows looked at, ${r.written} fingerprints written, ${r.skipped} skipped (no single FTS text)`);
    }
    if (o.mark) {
      const missing = countMissing(sqlite);
      if (missing > 0) log(`warning: ${missing} rows have no fingerprint and are not seen (run --backfill)`);
      const plan = planMarks(sqlite);
      log(`copies ${o.dryRun ? 'that would be marked' : 'to mark'}: ${plan.pairs.length} in ${plan.groups} group(s); dropped as stale: ${plan.stale}${dry}`);
      for (const p of plan.byProject.slice(0, 10)) log(`  ${p.project}: ${p.copies}`);
      if (!o.dryRun) {
        const r = applyMarks(sqlite, plan.pairs, { batch: o.batch });
        log(`marked: ${r.marked}, skipped: ${r.skipped}`);
      }
    }
    return 0;
  } finally {
    sqlite.close();
  }
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
