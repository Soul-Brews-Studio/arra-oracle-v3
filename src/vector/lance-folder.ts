/**
 * Where a LanceDB folder may lie (#3436, #3458): never inside a private vector root, however the path is spelled, and for
 * the shared store never a folder another user could plant a link in.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { PRIVATE_VECTOR_ROOT, privateVectorRoot } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export const NOT_SAFE = 'the vector folder is not safe to open';

/** `{"model": "...", "dimensions": 768}` next to the table, written with its first vectors: which model they came from. */
export const modelRecordPath = (dir: string, collection: string): string => path.join(dir, `${collection}.model.json`);

export function onDisk<T>(look: () => T): T {
  try { return look(); } catch (error) {
    throw new VectorStoreUnavailable((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'there is no vector store yet' : NOT_SAFE);
  }
}

/** By folder identity, as a path can be spelled in another case or go through a link; and by name, for the private root of another data dir. */
export function inPrivateRoot(real: string): boolean {
  if (real.split(path.sep).some((name) => name.toLowerCase() === PRIVATE_VECTOR_ROOT)) return true;
  const root = fs.statSync(privateVectorRoot(process.env), { throwIfNoEntry: false });
  if (!root) return false;
  for (let folder = real; ; folder = path.dirname(folder)) {
    const stat = onDisk(() => fs.statSync(folder));
    if (stat.dev === root.dev && stat.ino === root.ino) return true;
    if (folder === path.dirname(folder)) return false;
  }
}

/**
 * The shared store's folder and its table folder, as far as they exist. With no private space set, a group-writable folder is
 * let through (a umask of 002 makes one); with one, nobody else may write, as the general opener asks of its shared folders.
 */
export function assertSharedFolder(dir: string, collection: string): void {
  const others = privateSpaces().size > 0 ? 0o022 : 0o002;
  for (const folder of [dir, path.join(dir, `${collection}.lance`)]) {
    if (!fs.existsSync(folder)) continue;
    const real = onDisk(() => fs.realpathSync.native(folder));
    const stat = onDisk(() => fs.statSync(real));
    if (!stat.isDirectory() || (stat.mode & others) !== 0 || inPrivateRoot(real)) throw new VectorStoreUnavailable(NOT_SAFE);
  }
}
