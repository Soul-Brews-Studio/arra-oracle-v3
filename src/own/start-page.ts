/** What somebody sees who types `arra` and has no own arra yet. Every line that can be typed works on this machine as it stands there. */
import fs from 'node:fs';
import path from 'node:path';
import { count, line, say, typed } from './say.ts';
import { walkNotes } from './walk.ts';

/** macOS asks the person before a program may look in here: they are named and not opened. */
const ASKED_FIRST = ['Documents', 'Desktop', 'Downloads'];
const NO_NOTES = new Set([...ASKED_FIRST, 'Library', 'Applications', 'Pictures', 'Movies', 'Music', 'Public']);
/** ms. A big disk is not searched to its end for a greeting. */
const MOST = 1500;

/** The folders in the home that hold notes, the fullest first. */
function foldersWithNotes(home: string): Array<{ folder: string; notes: number }> {
  const until = performance.now() + MOST, found: Array<{ folder: string; notes: number }> = [];
  for (const entry of fs.readdirSync(home, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || NO_NOTES.has(entry.name)) continue;
    if (performance.now() > until) break;
    const folder = path.join(home, entry.name), notes = walkNotes(folder).notes.size;
    if (notes) found.push({ folder, notes });
  }
  return found.sort((a, b) => b.notes - a.notes);
}

export function startPage(home: string): void {
  const found = foldersWithNotes(home), closed = ASKED_FIRST.find((name) => fs.existsSync(path.join(home, name)));
  const folders = [
    ...found.slice(0, 3).map(({ folder, notes }) => line(`arra ${typed(folder)}`, count(notes, 'note'))),
    ...(found.length > 1 ? [line('arra ~', 'these, and what else I find in your home folder')] : []),
    ...(closed ? [line(`arra ~/${closed}`, 'I did not look into it')] : []),
  ];
  const tell = ['   arra remember "The spare key is with Auntie Muai."', '   arra "where is the spare key"'];
  say('I keep what you tell me, and find it when you ask. I know nothing yet.',
    ...(folders.length
      ? ['Give me a folder of notes (.md, .txt). I only read it:', ...folders, 'Or tell me something, and ask for it when you need it:', ...tell]
      : ['Tell me something, and ask for it when you need it:', ...tell, 'Or type arra and the name of a folder of notes (.md, .txt): I read them.']),
    'Everything I can do: arra help. The older commands: arra --help');
}
