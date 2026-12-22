/**
 * One line per step of a `private-store ... --apply` in ~/arra-exports/private-store-audit.jsonl (#3436): "refused", or
 * "started" before the first change and "finished" after it. The command, the space and counts; never an id, a text or a path.
 * A "started" line with no "finished" line of the same run is a run that was stopped.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const auditFile = (home: string): string => {
  if (process.env.NODE_ENV === 'test' && !path.resolve(home).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('a test may write the audit file below the temp directory only');
  return path.join(home, 'arra-exports', 'private-store-audit.jsonl');
};

export function openAudit(home: string, command: string | null, space: string | null) {
  const run = randomUUID();
  return (event: 'refused' | 'started' | 'finished', more: { result?: string; counts?: Record<string, number> } = {}): void => {
    const file = auditFile(home);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const fd = fs.openSync(file, 'a', 0o600);
    try {
      fs.fchmodSync(fd, 0o600);
      fs.writeSync(fd, `${JSON.stringify({ event, run, at: new Date().toISOString(), command, space, ...more })}\n`);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  };
}
