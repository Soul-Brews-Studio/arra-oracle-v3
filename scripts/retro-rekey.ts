#!/usr/bin/env bun
/**
 * Mark old-shape retro rows superseded by the new-shape rows that carry the path (Cluster A, PR2).
 *
 *   bun scripts/retro-rekey.ts --db <oracle.db> --dry-run   counts only, opens the database read-only
 *   ... --dry-run --assume-reread   a database nobody has re-read yet has no new-shape rows: project the ones a re-read
 *                                   of the same files would write (same sections and chunks) and count against those
 *   bun scripts/retro-rekey.ts --db <oracle.db> --apply     marks, one transaction per batch of 500
 *   bun scripts/retro-rekey.ts --db <oracle.db> --undo      clears exactly the marks made here (by reason tag)
 *
 * The database is named explicitly (--db, or ORACLE_DB_PATH): there is no default, so a run never lands on the live
 * data directory by accident. Snapshot first (a name outside the oracle.db.backup-* family). Output is counts only.
 * Nothing is deleted; the indexer makes the same marks as it re-reads a vault (src/indexer/retro-rekey.ts).
 */
import { Database } from 'bun:sqlite';
import { applyRekeys, loadRekeyCandidates, projectedRekeyCandidates, RETRO_REKEY_REASON, undoRekeys } from '@/indexer/retro-rekey.ts';
import { planRekeys, type RekeyPlan } from '@/indexer/retro-rekey-plan.ts';

type Mode = 'dry-run' | 'apply' | 'undo';

function parse(argv: string[]): { mode: Mode; db: string; project: boolean } | null {
  let mode: Mode | null = null;
  let project = false;
  let db = process.env.ORACLE_DB_PATH ?? '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run' || a === '--apply' || a === '--undo') { if (mode) return null; mode = a.slice(2) as Mode; }
    else if (a === '--assume-reread') project = true;
    else if (a === '--db') db = argv[++i] ?? '';
    else if (a.startsWith('--db=')) db = a.slice(5);
    else return null;
  }
  return mode && db && (!project || mode === 'dry-run') ? { mode, db, project } : null;
}

const count = (sqlite: Database, sql: string, ...args: string[]) => (sqlite.prepare(sql).get(...args) as { n: number }).n;

function report(sqlite: Database, plans: RekeyPlan[], candidates: { n: number; projected: boolean }) {
  const byKind: Record<string, number> = { chunk: 0, section: 0, file: 0 };
  const byProject = new Map<string, number>();
  for (const p of plans) {
    byKind[p.kind]++;
    const project = p.oldProject ?? '(no project)';
    byProject.set(project, (byProject.get(project) ?? 0) + 1);
  }
  const oldShapeLive = count(sqlite, `SELECT count(*) AS n FROM oracle_documents WHERE type = 'retro' AND instr(id, '/') = 0 AND superseded_by IS NULL AND superseded_at IS NULL AND (created_by = 'indexer' OR created_by IS NULL)`);
  console.log(`new-shape retro rows (live${candidates.projected ? ', projected' : ''}): ${candidates.n}`);
  console.log(`old-shape retro rows (live, indexer-made): ${oldShapeLive}`);
  console.log(`rows that would be marked: ${plans.length}  (chunk to chunk ${byKind.chunk}, to the section's first chunk ${byKind.section}, to the file's first chunk ${byKind.file})`);
  console.log(`old-shape rows left live (no same-file new row): ${oldShapeLive - plans.length}`);
  console.log(`by project (${byProject.size} projects):`);
  for (const [project, n] of [...byProject].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) console.log(`  ${String(n).padStart(7)}  ${project}`);
}

/**
 * A dry run opens the file read-only. A WAL database with no -shm beside it (a fresh copy) cannot be opened that
 * way, so it is opened normally; the dry run only ever reads.
 */
function open(path: string, readonly: boolean): Database {
  if (!readonly) return new Database(path);
  const ro = new Database(path, { readonly: true });
  try { ro.prepare('SELECT 1 FROM sqlite_master LIMIT 1').get(); return ro; } catch { ro.close(); return new Database(path); }
}

async function main() {
  const args = parse(process.argv.slice(2));
  if (!args) {
    console.error('usage: bun scripts/retro-rekey.ts --db <oracle.db> (--dry-run [--assume-reread] | --apply | --undo)   (ORACLE_DB_PATH works for --db)');
    process.exit(2);
  }
  const sqlite = open(args.db, args.mode === 'dry-run');
  try {
    if (args.mode !== 'dry-run') sqlite.exec('PRAGMA busy_timeout = 30000');
    if (args.mode === 'undo') {
      console.log(`cleared ${undoRekeys(sqlite)} mark(s) tagged "${RETRO_REKEY_REASON}"`);
      return;
    }
    const candidates = args.project ? projectedRekeyCandidates(sqlite) : loadRekeyCandidates(sqlite);
    if (args.project) console.log('PROJECTION: new-shape rows made up from the old rows source_file, not read from the database');
    const plans = await planRekeys(sqlite, candidates);
    report(sqlite, plans, { n: candidates.length, projected: args.project });
    if (args.mode === 'apply') {
      const r = applyRekeys(sqlite, plans);
      console.log(`applied: marked ${r.marked}, skipped (no longer live or not the indexer's) ${r.skipped}, refused by the database ${r.failed}`);
    }
  } finally {
    sqlite.close();
  }
}

await main();
