/**
 * `arra again`: throw the index away and read everything again, without a moment in which there is less than before.
 *
 *   1. nobody else may have it open; a copy is made beside it and checked
 *   2. in the copy, what was read from files goes; what was told or stored by an agent stays. Every folder is read again, every vector written anew
 *   3. only then the copy takes its place, and the old one is put aside whole, in `<arra>/.before/<time>`
 *
 * A database that is not whole any more cannot be copied: a new one is made from the folders and from the files of what was told.
 */
import fs from 'node:fs';
import path from 'node:path';
import { openAlone } from '@/cli/notes/hold-db.ts';
import { integrityCheck, vacuumInto } from '@/cli/data/copy-db.ts';
import { today } from './put-aside.ts';
import type { Again } from './again-read.ts';

export interface Changed extends Again { aside: string; whole: boolean }
/** What is made anew. Everything else in the folder (which folders are read, the choice of the embedder, what was put aside) goes along. */
const INDEX = /^(?:oracle\.db(?:-wal|-shm)?|lancedb|vectors\.db(?:-wal|-shm)?)$/;

const freeName = (at: string) => { let name = at; for (let n = 2; fs.existsSync(name); n++) name = `${at}-${n}`; return name; };

export async function again(dataDir: string, root: string, show: (line: string) => void): Promise<Changed> {
  const live = path.join(dataDir, 'oracle.db'), next = path.join(root, `.next-${process.pid}`), aside = freeName(path.join(root, '.before', `${today()}-${new Date().toTimeString().slice(0, 5).replace(':', '')}`));
  let whole = true;
  try { openAlone(live).close(); Bun.gc(true); whole = integrityCheck(live) === 'ok'; } catch (error) { if (/Another program/.test(String(error))) throw error; whole = false; }
  fs.mkdirSync(next, { mode: 0o700 });
  for (const name of fs.readdirSync(dataDir)) if (!INDEX.test(name)) fs.cpSync(path.join(dataDir, name), path.join(next, name), { recursive: true, preserveTimestamps: true });
  if (whole) vacuumInto(live, path.join(next, 'oracle.db'));
  const run = Bun.spawn([process.execPath, path.join(import.meta.dir, 'again-read.ts')], { env: { ...process.env, ORACLE_DATA_DIR: next, ORACLE_REPO_ROOT: root, ORACLE_DB_PATH: '', ARRA_AGAIN: whole ? 'copy' : 'new' }, stdout: 'pipe', stderr: 'pipe' });
  let text = '';
  for await (const part of run.stdout.pipeThrough(new TextDecoderStream())) { text += part; const step = /^step (.+)$/m.exec(part); if (step) show(step[1]!); }
  if (await run.exited) throw new Error(`Reading again did not work, and nothing was changed: ${(await new Response(run.stderr).text()).trim().split('\n').at(-1)}`);
  fs.mkdirSync(path.dirname(aside), { recursive: true });
  fs.renameSync(dataDir, aside);
  fs.renameSync(next, dataDir);
  return { ...JSON.parse(text.trim().split('\n').at(-1)!) as Again, aside, whole };
}
