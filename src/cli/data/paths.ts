/** Path comparisons for the data commands (#3353): symlink-aware, so a link cannot smuggle a target into a live dir. */
import fs from 'node:fs';
import path from 'node:path';

/** realpath of the deepest existing ancestor, plus the rest: works for a path that does not exist yet. */
export function realish(p: string): string {
  let at = path.resolve(p);
  const rest: string[] = [];
  for (;;) {
    try { return path.join(fs.realpathSync(at), ...rest.reverse()); } catch { /* keep climbing */ }
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    rest.push(path.basename(at));
    at = up;
  }
}

/** `child` is `parent` or beneath it. */
export function insideOrEqual(child: string, parent: string): boolean {
  const rel = path.relative(realish(parent), realish(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** A directory that exists and holds at least one entry. */
export function isNonEmptyDir(p: string): boolean {
  try { return fs.readdirSync(p).length > 0; } catch { return false; }
}
