/** One look at a folder: which files are notes, and what is not read there and why. Reads names and dates, no text. */
import fs from 'node:fs';
import path from 'node:path';
import { assertPrivateSpacesKnown } from '@/vault/private-setting.ts';

export interface Walked {
  /** Each note's file, and when it last changed: its words or its name, whichever is later. */
  notes: Map<string, number>;
  /** Files that are no notes, by their ending: `pdf` → 2. */
  others: Map<string, number>;
  /** Git clones inside: their ψ is read, the rest is somebody's program until a person names it. */
  clones: string[];
  /** Notes folders (ψ) that belong to a private space this shell does not name. */
  closed: string[];
}
const NOTE = /\.(?:md|mdx|txt)$/i;
const PASSED = new Set(['node_modules', 'dist', 'build', 'target', 'vendor', 'venv', '__pycache__', 'Pods', 'Library', 'Applications']);
const TOO_BIG = 2 * 1024 * 1024; // as `arra mine` has it

export function walkNotes(root: string, leave: ReadonlySet<string> = new Set()): Walked {
  const out: Walked = { notes: new Map(), others: new Map(), clones: [], closed: [] };
  const other = (kind: string) => out.others.set(kind, (out.others.get(kind) ?? 0) + 1);
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { other('folder that may not be opened'); return; }
    if (path.basename(dir) === 'ψ') { try { assertPrivateSpacesKnown(dir); } catch { out.closed.push(dir); return; } }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith('.') || leave.has(full)) continue;
      if (entry.isDirectory()) {
        if (PASSED.has(entry.name)) continue;
        if (!fs.existsSync(path.join(full, '.git'))) { walk(full); continue; }
        const psi = path.join(full, 'ψ');
        if (fs.existsSync(psi)) walk(psi); else out.clones.push(full);
      } else if (entry.isFile()) {
        if (!NOTE.test(entry.name)) { other(path.extname(entry.name).slice(1).toLowerCase() || 'file without an ending'); continue; }
        const { size, mtimeMs, ctimeMs } = fs.statSync(full);
        if (size > TOO_BIG) other('note over 2 MB'); else if (size) out.notes.set(full, Math.max(mtimeMs, ctimeMs));
      } else if (entry.isSymbolicLink()) other('link');
    }
  };
  walk(root);
  return out;
}
