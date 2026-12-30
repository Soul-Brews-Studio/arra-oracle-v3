/**
 * The server's own state files: its database with the two files beside it, its secrets. No read by path serves one (server/readable-path.ts), and none is opened
 * for the answer: a process that opens its database file by itself and closes it again gives up every lock it has on it (POSIX), and `realpath`, a copy and a read of
 * the head do that. The lock is how another program sees that the server is running. Without it `notes move-private-files` would not refuse, and the next program that
 * closes the database would take its log (`-wal`) away under the server, with what was stored since.
 */
import fs from 'node:fs';
import path from 'node:path';

const STATE_NAMES: RegExp[] = [
  /^mcp-http-token/i, /-token(\.(txt|json|key))?$/i, /\.db(-wal|-shm|-journal)?$/i, /\.sqlite3?(-wal|-shm)?$/i,
  /^serve\.sh/i, /^\.env/i, /\.pem$/i, /\.key$/i, /^id_[a-z0-9]+(\.pub)?$/i, /^oracle\.db\.export-.*\.json$/i,
  /^tier-overrides\.json$/i, // names notes of every space that moved one
  /^\.netrc$/i, /^credentials(\.(json|txt|ini))?$/i, /^\.npmrc$/i, /^\.pypirc$/i, /^\.git-credentials$/i, /\.(p12|pfx)$/i, /^kubeconfig$/i,
];

/** Is it the name of a state or secret file? By its last part, as it is written and as a disk that takes letters for one another reads it. */
export function isStateName(file: string): boolean {
  const name = path.basename(path.resolve('/', file)), read = name.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '');
  return STATE_NAMES.some((is) => is.test(name) || is.test(read));
}

/** The disk of /dev, where that is one of its own. */
const DEVICES = (() => { try { const { dev } = fs.statSync('/dev'); return dev === fs.statSync('/').dev ? null : dev; } catch { return null; } })();

/**
 * A name the kernel gives to a file that has one of its own: the number of an open file (macOS: /dev/fd/7, a plain file to the look), and its number on the disk
 * (/.vol/<disk>/<number>). It may be the database, and nothing but opening it says so: no page has such a name, so nothing is opened by it.
 */
const byNumber = (file: string, at: fs.Stats): boolean => !at.isDirectory() && (at.dev === DEVICES || file.startsWith('/.vol/'));

/** A file the server may open for what it says. The name of a page may begin like one of its own files, `mcp-http-token-howto.md`: that is a page all the same. A link is what it leads to. */
export function mayOpen(file: string): boolean {
  if (!file.endsWith('.md') && isStateName(file)) return false;
  try { const at = fs.lstatSync(file); return at.isSymbolicLink() ? mayOpen(realPlace(file)) : !byNumber(file, at); } catch { return !fs.existsSync(file); } // nothing is there to open
}

/** The path as it is written, from the root. `path.resolve` would take `d/..` out of it as text; the kernel goes into `d` first, and `d` may be a link to a folder elsewhere. */
const written = (file: string): string => (process.platform === 'win32' ? path.resolve(file) : path.isAbsolute(file) ? file : `${process.cwd()}/${file}`);

/**
 * Where the words of a link in `folder` lead, read as the kernel reads them: part by part, so a folder link on the way is entered before `..` leaves it again.
 * The last part is neither followed nor opened: `realPlace` looks at it next. (Windows: as text, as before; not looked at there.)
 */
function landing(folder: string, words: string): string {
  if (process.platform === 'win32') return path.resolve(folder, words);
  const whole = (words.startsWith('/') ? words : `${folder}/${words}`).replace(/\/+$/, ''), cut = whole.lastIndexOf('/'), last = whole.slice(cut + 1);
  if (last === '' || last === '.' || last === '..') return fs.realpathSync.native(whole || '/'); // the words name a folder
  return path.join(fs.realpathSync.native(whole.slice(0, cut) || '/'), last);
}

/**
 * Where a path really is, as `realpath` says it: the place the kernel opens when it is given the path. A state file (`state`: this one is), also one a link leads
 * to, is found by its folder and not opened. Throws when nothing is there, and for a name that is only a number.
 */
export function realPlace(file: string, state = false): string {
  const at = fs.lstatSync(file), own = () => fs.realpathSync.native(path.dirname(written(file)));
  if (at.isSymbolicLink()) { fs.statSync(file); return realPlace(landing(own(), fs.readlinkSync(file)), state); } // the look says it when the link leads round and round
  if (byNumber(file, at)) throw Object.assign(new Error('no place of a file: its name is a number'), { code: 'ENOENT' }); // for whoever asks, nothing is there
  return at.isFile() && (state || isStateName(file)) ? path.join(own(), path.basename(file)) : fs.realpathSync.native(file);
}

/** A copy of a state file, made by another process: on a disk that can, it takes no room until one of the two changes. */
export function copyState(from: string, to: string): void {
  if (process.platform === 'win32') return fs.copyFileSync(from, to); // a lock there is the handle's own
  const { exitCode, stderr } = Bun.spawnSync(['cp', ...process.platform === 'darwin' ? ['-c'] : [], path.resolve(from), path.resolve(to)]);
  if (exitCode !== 0) throw new Error(stderr.toString().trim() || `cp ended with ${exitCode}`);
}
