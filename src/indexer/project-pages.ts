/**
 * The pages of one name in the folders of all projects, `github.com/<owner>/<repo>` below each place such folders lie (row-source.ts).
 *
 * The project a row names is not always the folder its page lies in. A run of one project's folder makes it from the path for an inbox, the notes on a repo and the
 * folder of a crew (auto-derive.ts), and the head of any page can say another one. Then nothing in the row says where the page is, but its name and its words.
 *
 * Nothing is listed before a name is asked for, and each folder once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { mayOpen } from '../util/state-file.ts';

const namesIn = (dir: string): string[] => { try { return fs.readdirSync(dir); } catch { return []; } };
const isPage = (file: string) => { try { return fs.statSync(file).isFile() && mayOpen(file); } catch { return false; } };

/** Answers with the files of a name. What stands before its `ψ/` does not count; a name without one has none. */
export function pagesIn(places: string[]): (name: string) => string[] {
  const inside = (dir: string) => namesIn(dir).map((name) => path.join(dir, name)), listed = new Map<string, Map<string, string[]>>();
  let folders: string[] | null = null;
  /** The project folders that have it: asked of the folder it is in, which is read once in each project that has that. */
  const having = (name: string): string[] => {
    const dir = path.posix.dirname(name);
    if (!listed.has(dir)) {
      const all = new Map<string, string[]>();
      for (const folder of dir === '.' ? folders ??= places.flatMap(inside).flatMap(inside).flatMap(inside) : having(dir)) for (const one of namesIn(path.join(folder, dir))) { const known = all.get(one); if (known) known.push(folder); else all.set(one, [folder]); }
      listed.set(dir, all);
    }
    return listed.get(dir)!.get(path.posix.basename(name)) ?? [];
  };
  return (name) => { const from = /(?:^|\/)(ψ\/.+)$/.exec(name)?.[1]; return from ? having(from).map((folder) => path.join(folder, from)).filter(isPage) : []; };
}
