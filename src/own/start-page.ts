/** What a machine that has no arra yet sees when somebody types `arra`: what it is for, and the lines that can be typed next. Looks at names only. */
import fs from 'node:fs';
import path from 'node:path';
import { at, count, say, typed } from './say.ts';
import { walkNotes } from './walk.ts';

/** macOS asks the person before a program may look in here, so they are named and not opened. */
const ASKED_FIRST = ['Documents', 'Desktop', 'Downloads'], NO_NOTES = new Set([...ASKED_FIRST, 'Library', 'Applications', 'Pictures', 'Movies', 'Music', 'Public']);
const MOST = 1500; // ms: a big disk is not searched to its end for a greeting

export async function startPage(home = process.env.HOME!): Promise<number> {
  const until = performance.now() + MOST, found: Array<[folder: string, notes: number]> = [];
  let all = true;
  for (const entry of fs.readdirSync(home, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || NO_NOTES.has(entry.name)) continue;
    if (performance.now() > until) { all = false; break; }
    const notes = walkNotes(path.join(home, entry.name)).notes.size;
    if (notes) found.push([path.join(home, entry.name), notes]);
  }
  found.sort((a, b) => b[1] - a[1]);
  const line = (command: string, what: string) => `   ${command.padEnd(26)} ${what}`, closed = ASKED_FIRST.filter((name) => fs.existsSync(path.join(home, name)));
  say('I keep what you tell me and find it again when you ask in your own words. I know nothing yet.', '',
    ...(found.length ? ['Folders with notes here:', ...found.slice(0, 5).map(([folder, notes]) => line(`arra ${typed(folder)}`, count(notes, 'note'))), ...(found.length > 1 ? [line('arra ~', `all of them (${count(found.reduce((sum, [, n]) => sum + n, 0), 'note')}${all ? '' : ' or more'})`)] : [])] : ['Give me a folder of notes (.md, .txt):', line('arra ~/notes', '')]),
    ...(closed.length ? [line(`arra ~/${closed[0]}`, `not looked into yet: ${closed.map((name) => at(path.join(home, name))).join(', ')}`)] : []),
    'Or tell me something:', line('arra remember "The spare key is with Auntie Muai."', ''));
  return 0;
}

/** `arra help`: everything there is to know. `arra --help` lists the older commands, for a server and for programs, as it always did. */
export function helpPage(): number {
  const line = (command: string, what: string) => `   ${command.padEnd(28)} ${what}`;
  say(line('arra', 'what I know; then ask me, line by line'), line('arra <folder>', 'I read its notes (.md, .txt) and follow what changes there'), line('arra "<question>"', 'what your notes say, or that they say nothing'),
    line('arra remember "<sentence>"', 'I keep it, as a small file in ~/arra/told'), line('arra forget that', 'take back what I showed last; arra forget <folder>: leave that folder out'), line('arra again', 'throw the index away and read everything again'),
    line('arra pack <folder>', 'its notes in one file, for another machine; type there: arra <that file>'), line('arra friend', 'how good am I? Measured here and now'), 'Your folders are never written to, and nothing is deleted: what goes is put aside, and I say where.', 'For an agent: arra mcp. The older commands: arra --help');
  return 0;
}
