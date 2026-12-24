/**
 * The last step of a move: the old file leaves the shared folder. Nothing is deleted on a promise: the file is first
 * renamed out of the shared folder, then compared with the copy, and only an equal one goes. One that was edited after it was
 * copied, and still says that it is the note, lies beside the copy: the copy is never written over. One that does not say so can be
 * somebody's new file under the old name: it stays where it is.
 */
import fs from 'node:fs';
import path from 'node:path';
import { append, heldPath, synced, type Entry } from './journal.ts';
import { sha256File } from './private-files.ts';

/** Keep a file under a name of its own next to where it lies; the space's index run finds it there. */
export function setAside(file: string, as = file): string {
  const name = `${as.replace(/\.md$/, '')}_edited-${sha256File(file).slice(0, 8)}.md`;
  if (!fs.existsSync(name)) { fs.renameSync(file, name); return name; }
  if (sha256File(name) === sha256File(file)) { fs.unlinkSync(file); return name; } // the same text is kept already
  const other = name.replace(/\.md$/, `-${Date.now()}.md`); // somebody edited the one that was kept: both stay
  fs.renameSync(file, other);
  return other;
}

/** `isNote`: does a file with other bytes say that it is the note? `edited`: a changed one was kept beside the copy. `left`: it stays in the shared folder. */
export function takeAway(root: string, entry: Entry, isNote: (file: string) => boolean): { edited: boolean; left: boolean } {
  const from = path.resolve(entry.base ?? root, entry.from), held = heldPath(root, entry.to);
  let left = false;
  // Both there: a run died between the copy to `held` and the end of the old one (another disk), or somebody made a new file of that name.
  if (fs.existsSync(from) && fs.existsSync(held)) { if (sha256File(from) === sha256File(held)) fs.unlinkSync(from); else left = true; }
  else if (fs.existsSync(from)) {
    if (sha256File(from) !== entry.sha256 && !isNote(from)) left = true;
    else try { fs.renameSync(from, held); } catch (error) {
      if ((error as { code?: string }).code !== 'EXDEV') throw error;
      const text = fs.readFileSync(from); // the vault repo may be on another disk
      synced(`${held}.partial`, text, 'w');
      fs.renameSync(`${held}.partial`, held);
      if (!text.equals(fs.readFileSync(from))) { fs.unlinkSync(held); return takeAway(root, entry, isNote); }
      fs.unlinkSync(from);
    }
  }
  append(root, entry.to, { done: entry.to });
  return { edited: settleHeld(root, entry), left };
}

/** The file that was taken out of the shared folder, compared with its copy. True when it was changed: it is kept beside the copy. */
export function settleHeld(root: string, entry: Entry): boolean {
  const held = heldPath(root, entry.to), to = path.resolve(root, entry.to);
  if (!fs.existsSync(held)) return false;
  if (!fs.existsSync(to)) { fs.renameSync(held, to); return sha256File(to) !== entry.sha256; } // the only text there is
  const now = sha256File(held);
  if (now === sha256File(to) || now === entry.sha256) { fs.unlinkSync(held); return false; } // the same, or only the copy was edited since
  setAside(held, to);
  return true;
}
