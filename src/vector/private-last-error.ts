/**
 * Why the last run of a private space's job stopped (#3436), for `private-store status`: a name and, for our own errors, the
 * fixed sentence (store-unavailable.ts). Never a message of another error, which may repeat a note's text. Beside the stores,
 * not in them, so that a store that was never made can still say why.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateVectorRoot } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export interface LastError { at: string; name: string; reason: string }

const fileOf = (space: string) => path.join(path.dirname(privateVectorRoot(process.env)), 'private-vector-status', `${space}.json`);

export function keepLastError(space: string, error: unknown): void {
  const raw = (error as { name?: unknown } | null)?.name;
  const name = typeof raw === 'string' && /^\w{1,60}$/.test(raw) ? raw : 'Error';
  const reason = error instanceof VectorStoreUnavailable ? error.message : '';
  try {
    const file = fileOf(space);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), name, reason }), { mode: 0o600 });
  } catch { /* status says nothing then; the console line is there */ }
}

export function clearLastError(space: string): void {
  try { fs.rmSync(fileOf(space), { force: true }); } catch { /* the next failure writes it again */ }
}

export function lastError(space: string): LastError | null {
  try { return JSON.parse(fs.readFileSync(fileOf(space), 'utf8')) as LastError; } catch { return null; }
}
