/**
 * One line per step of a `notes ... --apply` in ~/arra-exports/notes-audit.jsonl (#3456): "refused", or "started" before the
 * first change and "finished" after it. Counts, table names, the space and paths; never a note id or a text. A "started" line
 * with no "finished" line of the same run is a run that was stopped.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AuditFacts { command: string | null; space: string | null; dataDir: string | null; backup: string | null }
export interface Audit {
  refused(result: string): void;
  started(before: unknown): void;
  finished(before: unknown, after: unknown, result: string): void;
}

/** Local time with its offset, as in 2026-01-31T09:05:07+07:00. */
export function localIso(date: Date): string {
  const offset = -date.getTimezoneOffset(), pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  return `${new Date(date.getTime() + offset * 60_000).toISOString().slice(0, 19)}${offset < 0 ? '-' : '+'}${pad(offset / 60)}:${pad(offset % 60)}`;
}

export function auditFile(home: string): string {
  // A test may write below the temp directory only. Comparing with the real home would not do: in Bun os.userInfo().homedir
  // follows $HOME, which tests change.
  if (process.env.NODE_ENV === 'test' && !path.resolve(home).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('a test may write the audit file below the temp directory only');
  return path.join(home, 'arra-exports', 'notes-audit.jsonl');
}

export function openAudit(home: string, facts: AuditFacts): Audit {
  const run = randomUUID();
  const write = (event: string, more: Record<string, unknown>) => {
    const file = auditFile(home);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const line = { event, run, at: localIso(new Date()), user: os.userInfo().username, command: facts.command, space: facts.space, data_dir: facts.dataDir, backup: facts.backup, ...more };
    const fd = fs.openSync(file, 'a+', 0o600);
    try {
      fs.fchmodSync(fd, 0o600);
      // A torn line (a full disk) is ended first, and a short write is finished or throws: "started" must be on disk whole.
      const size = fs.fstatSync(fd).size, last = Buffer.alloc(1);
      if (size > 0) fs.readSync(fd, last, 0, 1, size - 1);
      const data = Buffer.from(`${size > 0 && last[0] !== 10 ? '\n' : ''}${JSON.stringify(line)}\n`);
      for (let done = 0; done < data.length;) {
        const wrote = fs.writeSync(fd, data, done);
        if (wrote <= 0) throw new Error('the audit line could not be written whole');
        done += wrote;
      }
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  };
  return {
    refused: (result) => write('refused', { result }),
    started: (before) => write('started', { before }),
    finished: (before, after, result) => write('finished', { before, after, result }),
  };
}
