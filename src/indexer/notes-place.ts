/**
 * Where this server keeps its notes: in the ψ of its notes root, and in its vault. The name of a file in the row of a tool, in a trace and on the list of
 * closed files counts from there. An index run or a list may read another folder, the one of a project: there `ψ/inbox/handoff/x.md` is another file, and what is
 * known of a file is asked for the place it really has.
 */
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { realOf } from './row-source.ts';

const PSI = 'ψ';
/** The real place of a root's ψ, whether it is there or not. Two roots with one ψ are one place. */
export const psiOf = (root: string): string => { const at = path.join(realOf(root), PSI); return realOf(at); };
/** The names, by the real places they mean: below `psi`, the real place of a notes root's ψ, and in the vault. `here`: is that notes root the one of this process? Another one is only compared, never read. */
export function byPlace(names: Iterable<string>, vaultRoot: string | null, psi = psiOf(REPO_ROOT), here = true): Map<string, string[]> {
  const out = new Map<string, string[]>(), put = (at: string, name: string) => { const known = out.get(at); if (known) known.push(name); else out.set(at, [name]); };
  for (const name of names) {
    const inPsi = name.startsWith(`${PSI}/`), own = inPsi ? path.join(psi, name.slice(PSI.length + 1)) : here ? path.resolve(REPO_ROOT, name) : null;
    if (own) put(here ? realOf(own) : own, name);
    if (vaultRoot) put(realOf(path.resolve(vaultRoot, name)), name);
  }
  return out;
}
