/**
 * ORACLE_LOG_SLOW_SQL_MS=<ms> logs every SQLite statement that takes longer than <ms>, with its SQL and
 * the first app frames of the JS stack. SQLite runs on the server's only thread, so one slow statement
 * freezes every request; the request log could not name it when the statement came from a timer or a
 * callback rather than a request (2026-11-30: the hub sat at 99% CPU in an FTS full scan for minutes with
 * no open request to blame). Off unless the env var is set; wraps Statement.all/get/run/values once.
 */
import { Database } from 'bun:sqlite';

let installed = false;

export function installSlowSqlLog(env: Record<string, string | undefined> = process.env): boolean {
  const ms = Number(env.ORACLE_LOG_SLOW_SQL_MS);
  if (installed || !Number.isFinite(ms) || ms <= 0) return false;
  installed = true;
  const wrapped = new WeakSet<object>();
  const wrap = (st: any, text: unknown) => {
    if (!st || wrapped.has(st)) return st;
    wrapped.add(st);
    for (const name of ['all', 'get', 'run', 'values'] as const) {
      const original = st[name];
      if (typeof original !== 'function') continue;
      st[name] = (...args: unknown[]) => {
        const t0 = performance.now();
        try {
          return original.apply(st, args);
        } finally {
          const took = performance.now() - t0;
          if (took >= ms) {
            const sql = String(text) // the SQL as written: String(st) is the SQL with its values filled in, note text included
              .replace(/\s+/g, ' ').trim().slice(0, 300);
            const where = (new Error().stack ?? '').split('\n').slice(2)
              .filter((l) => l.includes('/src/') && !l.includes('slow-sql')).slice(0, 4).map((l) => l.trim()).join(' <- ');
            console.warn(`[slow-sql] ${Math.round(took)}ms ${name}: ${sql} @ ${where}`);
          }
        }
      };
    }
    return st;
  };
  const proto = Database.prototype as any;
  for (const m of ['prepare', 'query'] as const) {
    const original = proto[m];
    proto[m] = function (this: Database, ...args: unknown[]) { return wrap(original.apply(this, args), args[0]); };
  }
  return true;
}
