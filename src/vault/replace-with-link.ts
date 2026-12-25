/**
 * The --symlink step of a vault migrate: a repo's own ψ makes room for a link to its folder in the vault.
 *
 * It was `rm -r` once, after a copy that leaves things out on purpose (messages in ψ/inbox) and, since a private space's
 * files are left out too, their only copy. So: when one entry of the ψ has no equal file in the vault, the ψ stays. And it is
 * moved aside, never removed: a file written in the last moment is in the folder beside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_SINCE } from '../indexer/private-since.ts';

type InVault = (relativePath: string, fullPath: string) => boolean;

/** Holds no text of anybody: an empty placeholder, what a file browser leaves, or the time the server writes anew. */
const isNothing = (name: string, size: number) => name === '.DS_Store' || name === PRIVATE_SINCE || (name === '.gitkeep' && size === 0);

/** How many entries of the ψ have no equal file in the vault. A link, a nested repo or a folder a sync never walks counts as one. */
export function notInVault(psiDir: string, inVault: InVault): number {
  let left = 0;
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name), at = `${rel}/${entry.name}`;
      if (entry.name === '.git' || entry.name === 'node_modules') left += 1;
      else if (entry.isDirectory()) walk(full, at);
      else if (!entry.isFile()) left += 1;
      else if (!isNothing(entry.name, fs.statSync(full).size) && !inVault(at, full)) left += 1;
    }
  };
  walk(psiDir, 'ψ'); // a folder that cannot be read throws: nothing is replaced
  return left;
}

/** Answers where the old ψ is now, or how many of its files the vault lacks (and then nothing changed). */
export function replaceWithLink(psiDir: string, target: string, inVault: InVault): { aside: string } | { left: number } {
  const before = notInVault(psiDir, inVault);
  if (before) return { left: before };
  fs.mkdirSync(target, { recursive: true });
  const aside = path.join(path.dirname(psiDir), `.psi-before-vault-${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}`);
  fs.mkdirSync(aside); // throws when it is there
  fs.writeFileSync(path.join(aside, '.gitignore'), '*\n'); // the repo may be a public one that ignores ψ/ by name
  const old = path.join(aside, 'notes');
  fs.renameSync(psiDir, old);
  let left = 0;
  try {
    left = notInVault(old, inVault); // written between the count and the move
    if (!left) { fs.symlinkSync(target, psiDir); return { aside: old }; }
  } catch (error) {
    putBack(old, psiDir);
    throw error;
  }
  putBack(old, psiDir);
  return { left };
}

function putBack(old: string, psiDir: string): void {
  try { fs.renameSync(old, psiDir); } catch (error) {
    throw new Error(`The ψ folder could not be put back: all its files are in ${old} (${(error as Error).message})`);
  }
}
