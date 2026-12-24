/** Taking something out again, as a person reads it: a thing that was told, or a whole folder. Each prints the line that brings it back. */
import { folders } from './folders.ts';
import { forget, forgetThat } from './forget.ts';
import { whenFree } from './read-say.ts';
import { at, count, say, typed } from './say.ts';

export async function forgetThatCommand(): Promise<number> {
  const gone = await whenFree(forgetThat);
  if (!gone) { say('I showed you no note just now. Ask first, then type: forget that'); return 1; }
  if (!gone.aside) { say(`That note is a file of yours: ${at(gone.file)}. Change it or move it away, and I follow.`); return 1; }
  say('Forgotten. To bring it back:', `   mv ${typed(gone.aside)} ${typed(gone.file)}`); return 0;
}

export async function forgetCommand(folder: string): Promise<number> {
  const { known, notes } = await whenFree(() => forget(folder));
  if (!known) { say(`I do not read ${at(folder)}. My folders: ${folders().map(at).join(', ')}.`); return 1; }
  say(`${at(folder)} is out: ${count(notes, 'note')} less. Its files were not touched. To bring it back: arra ${typed(folder)}`); return 0;
}
