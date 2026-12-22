/**
 * What a snapshot push may name. `file` is a snapshot archive of this node and `dest` a folder that is not part of
 * this node's own state: both come from a caller (CLI, HTTP, MCP) and neither may steer a copy outside its place.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { dataDir } from './state.ts';

const snapshotDir = (dir: string) => path.join(dir, 'snapshots'); // the same folder as snapshot.ts snapshotDir

const SYSTEM_DIRS = ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/dev', '/proc', '/sys', '/System', '/Library', '/Applications', '/private/etc'];
const HOME_STATE = ['.config', '.ssh', '.aws', '.gnupg', 'Library'];

const real = (p: string): string => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

function within(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** The archive to push: a bare `*.tar.zst` name that really lives in the snapshot folder. */
export function snapshotFileOrThrow(file: string, dir = dataDir(), verb = 'push'): string {
  if (file !== path.basename(file) || !file.endsWith('.tar.zst') || file.includes('\0') || file.startsWith('.')) {
    throw new Error(`snapshot ${verb}: file must be the name of a .tar.zst snapshot in the snapshots folder`);
  }
  const full = path.join(snapshotDir(dir), file);
  if (!fs.existsSync(full)) throw new Error(`snapshot ${verb}: no snapshot named ${file}`);
  if (!within(real(snapshotDir(dir)), real(full))) throw new Error(`snapshot ${verb}: file must be inside the snapshots folder`);
  if (fs.statSync(full).nlink > 1) throw new Error(`snapshot ${verb}: a hard-linked snapshot is refused (it may be another file)`);
  return file;
}

/** The folder to push into: absolute, outside this node's data dir, its code, its served frontend, home state and system folders. */
export function snapshotDestOrThrow(dest: string, dir = dataDir()): string {
  if (!path.isAbsolute(dest) || dest.includes('\0')) throw new Error('snapshot push: dest must be an absolute folder');
  // the nearest existing ancestor decides where a not-yet-created folder would land
  let probe = path.resolve(dest);
  while (!fs.existsSync(probe) && path.dirname(probe) !== probe) probe = path.dirname(probe);
  const target = path.join(real(probe), path.relative(probe, path.resolve(dest)));
  const home = real(process.env.HOME?.trim() || os.homedir());
  const barred = [
    real(dir), path.resolve(dir), real(REPO_ROOT), ...(process.env.ORACLE_FRONTEND_DIST ? [real(process.env.ORACLE_FRONTEND_DIST)] : []),
    ...SYSTEM_DIRS.map(real), ...HOME_STATE.map((d) => path.join(home, d)),
  ];
  if (barred.some((b) => within(b, target))) throw new Error('snapshot push: dest cannot be inside this node\'s data, code or a system folder');
  return path.resolve(dest);
}
