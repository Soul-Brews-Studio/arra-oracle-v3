/**
 * Two files, or two folders, change places in one step: at no moment is one of the two names missing. The system can do that (`renamex_np` with RENAME_SWAP on
 * macOS, `renameat2` with RENAME_EXCHANGE on Linux), but neither Node nor Bun has a word for it, so the system is asked directly.
 *
 * Where it cannot (an old system, some network disks) it goes in steps: a file is still there at every moment, a folder is missing for the time of one rename.
 */
import { dlopen } from 'bun:ffi';
import fs from 'node:fs';

const HERE = -100, EXCHANGE = 2; // AT_FDCWD, and the flag, which has the same number on both systems
const c = (place: string) => Buffer.from(`${place}\0`);

function bySystem(a: string, b: string): boolean {
  try {
    if (process.platform === 'darwin') {
      const { symbols } = dlopen('libSystem.B.dylib', { renamex_np: { args: ['cstring', 'cstring', 'u32'], returns: 'i32' } });
      return symbols.renamex_np(c(a), c(b), EXCHANGE) === 0;
    }
    const { symbols } = dlopen('libc.so.6', { renameat2: { args: ['i32', 'cstring', 'i32', 'cstring', 'u32'], returns: 'i32' } });
    return symbols.renameat2(HERE, c(a), HERE, c(b), EXCHANGE) === 0;
  } catch { return false; } // no such library or no such word in it
}

export function changePlaces(a: string, b: string, system = bySystem): void {
  if (system(a, b)) return;
  const third = `${b}.${process.pid}`;
  if (fs.statSync(a).isDirectory()) fs.renameSync(a, third); // a folder can have only one name
  else try { fs.linkSync(a, third); } catch { fs.copyFileSync(a, third); } // on some disks (a stick) a file too: then all of it is written once more
  fs.renameSync(b, a);
  fs.renameSync(third, b);
}
