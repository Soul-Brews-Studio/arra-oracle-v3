/** A consistent copy of a live SQLite file (#3353): VACUUM INTO from a read-only connection. Never touches the source. */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/** Row count per table. A table that cannot be counted (a virtual table whose module is missing) is -1 on both sides. */
export function rowCounts(dbPath: string): Record<string, number> {
  const db = new Database(dbPath, { readonly: true });
  try {
    const tables = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>;
    const out: Record<string, number> = {};
    for (const { name } of tables) {
      try { out[name] = (db.query(`SELECT count(*) AS n FROM "${name.replace(/"/g, '""')}"`).get() as { n: number }).n; } catch { out[name] = -1; }
    }
    return out;
  } finally { db.close(); }
}

/** Copy `src` to a new file `dest`: committed rows only, a snapshot even while a writer holds a transaction open. */
export function vacuumInto(src: string, dest: string): void {
  // A WAL database whose server stopped cleanly has no -wal/-shm, and a read-only open of that cannot create them (and
  // a failed attempt must not leave them behind in the source). With no side files the main file is complete: copy it
  // aside and vacuum the copy. Beside `dest`, not in the temp directory: a stopped export then leaves it in the folder the
  // person named and will look at (#3456). A live database keeps its side files and is read through them.
  if (!isWal(src) || fs.existsSync(`${src}-wal`) || fs.existsSync(`${src}-shm`)) return vacuumReadonly(src, dest);
  const dir = fs.mkdtempSync(path.join(path.dirname(dest), 'data-vacuum-'));
  try {
    const copy = path.join(dir, 'copy.db');
    fs.copyFileSync(src, copy);
    const db = new Database(copy);
    try { db.query('VACUUM INTO ?').run(dest); } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true }); }
}

/** Bytes 18 and 19 of the SQLite header are 2 when the file is in WAL mode. */
function isWal(file: string): boolean {
  const fd = fs.openSync(file, 'r');
  try {
    const h = Buffer.alloc(20);
    fs.readSync(fd, h, 0, 20, 0);
    return h[18] === 2 && h[19] === 2;
  } finally { fs.closeSync(fd); }
}

function vacuumReadonly(src: string, dest: string): void {
  const db = new Database(src, { readonly: true });
  try { db.query('VACUUM INTO ?').run(dest); } finally { db.close(); }
}

/** PRAGMA integrity_check on a read-only open; returns 'ok' or the first complaint. */
export function integrityCheck(dbPath: string): string {
  const db = new Database(dbPath, { readonly: true });
  try { return String((db.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check); } finally { db.close(); }
}
