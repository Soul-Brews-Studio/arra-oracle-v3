/** A move changes files and rows together, so it runs alone: no server, no MCP process, no index run beside it. */
import { Database } from 'bun:sqlite';

export const IN_USE = 'Another program has this database open (a server, an MCP process or an index run): stop it first. Nothing was changed.';

/**
 * Open the database so that nobody else has it open, and nobody can open it until this handle is closed. In WAL mode every
 * open connection keeps a shared lock on the file, an idle one too, so taking the exclusive one says whether we are alone.
 */
export function openAlone(dbPath: string): Database {
  const sqlite = new Database(dbPath, { readwrite: true });
  try {
    sqlite.exec('PRAGMA busy_timeout = 1000');
    sqlite.exec('PRAGMA locking_mode = EXCLUSIVE');
    sqlite.exec('BEGIN EXCLUSIVE');
    sqlite.exec('COMMIT');
    return sqlite;
  } catch (error) {
    sqlite.close();
    if (/locked|busy/i.test(String(error))) throw new Error(IN_USE);
    throw error;
  }
}

/**
 * The same for a database that gives its place to another one. What its -wal holds goes into the file itself, and the handle keeps no file beside it:
 * SQLite takes those away by their PATH when it closes, and by then they are the new one's. Outside WAL mode it also refuses to write when another
 * file has the name: a program that opened this one and waited for the lock gets an error, and learns nothing into a database that was put aside.
 */
export function openToReplace(dbPath: string): Database {
  const sqlite = openAlone(dbPath);
  try {
    for (const mode of ['delete', 'memory']) {
      const { journal_mode: now } = sqlite.query(`PRAGMA journal_mode = ${mode}`).get() as { journal_mode: string };
      if (now !== mode) throw new Error(`it stays in journal mode ${now}`);
    }
    return sqlite;
  } catch (error) { letGo(sqlite); throw error; }
}

/** Close it for the next one of this process: a prepared statement that was not freed yet keeps the file locked after `close()`. */
export function letGo(sqlite: Database): void {
  sqlite.close();
  Bun.gc(true);
}
