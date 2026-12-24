/** A folder in the system's temp dir for the copies a dry run reads, which may hold every private note: gone at the end, and gone when the run is stopped. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dirs = new Set<string>();
const away = (dir: string) => { fs.rmSync(dir, { recursive: true, force: true }); dirs.delete(dir); };
/** One listener for all folders: the first one that ends the process would leave the others' there. */
const stops = Object.entries({ SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }).map(([signal, code]) => [signal, () => { for (const dir of dirs) away(dir); process.exit(code); }] as const);
let listening = false;

/** The caller calls `away` when it is done, also after an error. */
export function scratchDir(name: string): { dir: string; away: () => void } {
  if (!listening) for (const [signal, stop] of stops) process.on(signal, stop);
  listening = true;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  dirs.add(dir);
  return { dir, away: () => { away(dir); setImmediate(rest); } };
}

/** A turn later: a signal that came during synchronous work reaches its listener only then, and without one it would be lost and the command go on. */
function rest(): void {
  if (dirs.size || !listening) return;
  for (const [signal, stop] of stops) process.off(signal, stop);
  listening = false;
}
