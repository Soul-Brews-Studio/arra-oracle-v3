/** What a person reads when folders are read: how many notes, what was left out and why, what is new or gone since, and how the search goes. */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { addFolder, folders, notesKnown, type ReadFolder } from './folders.ts';
import { setUpMeaning, writeVectors } from './meaning.ts';
import { at, count, faint, isPerson, say, typed } from './say.ts';
import { inTurn, readWhatIsNew } from './up-to-date.ts';

const BY_WORDS = 'I search by words only: ask with words that stand in the note. (With Ollama and `ollama pull embeddinggemma` I would understand other words and languages too.)';
export const howISearch = (model?: string) => (model ? `I search by words and by meaning (${model}, on this machine).` : BY_WORDS);

function notRead({ others, clones, closed }: Pick<ReadFolder, 'others' | 'clones' | 'closed'>): string[] {
  const kinds = [...others].sort((a, b) => b[1] - a[1]), n = kinds.reduce((sum, [, one]) => sum + one, 0);
  return [
    ...(n ? [`   Not read: ${count(n, 'other file')} (${kinds.slice(0, 5).map(([kind, one]) => `${one} ${kind}`).join(', ')}${kinds.length > 5 ? ', ...' : ''}); I read .md and .txt.`] : []),
    ...(clones.length ? [`   Passed over: ${count(clones.length, 'git clone')} (${clones.slice(0, 2).map(at).join(', ')}${clones.length > 2 ? ', ...' : ''}); name one to read it.`] : []),
    ...(closed.length ? [`   Closed: ${closed.map(at).join(', ')} holds notes of a private space, and this shell does not say which spaces are private. Nothing of it was read. To read the rest of it: ORACLE_PRIVATE_SPACES="their,names" arra ${typed(closed[0]!)}`] : []),
  ];
}

const OTHER = 'Another window of arra reads just now';
/** Waits for another window of arra that changes what is known, however long, and says so. */
export async function whenFree<T>(work: () => Promise<T>): Promise<T> {
  const soon = await inTurn(work, 1500);
  if (soon) return soon.done;
  say(faint(`(${OTHER}. I go on when it is done.)`));
  return (await inTurn(work, Infinity))!.done;
}
/** Looks at the folders, reads what is new, and says so in at most one line for each folder where something happened. `must`: also when another window is at it for long; else null, and `meanwhile` is said. */
export async function bringUpToDate(tellAll?: string, must = false, meanwhile = 'what it has not read yet is missing here'): Promise<ReadFolder[] | null> {
  const look = () => readWhatIsNew((line) => isPerson() && process.stdout.write(`\r${line}`)), read = must ? await whenFree(look) : (await inTurn(look, 1500))?.done;
  if (!read) { say(faint(`(${OTHER}: ${meanwhile}.)`)); return null; }
  for (const one of read) {
    if (one.folder === tellAll) continue;
    if (one.away) say(faint(one.away < 0 ? `(${at(one.folder)} is not there now; I still know its notes.)` : `(${one.away} files of ${at(one.folder)} are gone, more than half: I keep their notes. To let them go: arra again)`));
    else if (one.fresh || one.gone) say(faint(`(${[one.fresh ? `${count(one.fresh, 'new or changed note')} in ${at(one.folder)}` : '', one.gone ? `${count(one.gone, 'file')} ${one.gone === 1 ? 'is' : 'are'} gone from ${at(one.folder)}, the words kept in ${at(path.dirname(one.aside ?? ''))}` : ''].filter(Boolean).join('; ')})`));
  }
  return read;
}

export async function stateCommand(): Promise<number> {
  const read = await bringUpToDate(), told = read?.find((one) => one.folder === REPO_ROOT), model = await setUpMeaning();
  if (!read) { say(`So far I know ${count(notesKnown(), 'note')}.`); return 0; }
  if (model && !read.some((one) => one.fresh)) await writeVectors();
  const own = read.filter((one) => one.folder !== REPO_ROOT);
  say(`I know ${count(read.reduce((sum, one) => sum + one.files, 0), 'note')}: ${[...own.map((one) => `${count(one.files, 'note')} in ${at(one.folder)}`), `${told?.files ?? 0} here in ${at(REPO_ROOT)}`].join(', ')}.`, howISearch(model));
  return 0;
}

export async function readCommand(folder: string): Promise<number> {
  if (/\/ψ\/tenants(?:\/|$)/.test(fs.realpathSync(folder).normalize('NFC'))) { say(`${at(folder)} belongs to a space of another arra. Its notes stay there: nothing was read.`); return 1; }
  const fresh = addFolder(folder), model = await setUpMeaning(), read = (await bringUpToDate(folder, true))!, one = read.find((each) => each.folder === folder);
  if (!one) { const whole = folders().find((each) => folder.startsWith(`${each}/`)); say(`${at(folder)} is read already, as a part of ${at(whole ?? '')}.`); }
  else say(`${fresh ? 'Read' : 'Read again'} ${at(folder)}: ${count(one.files, 'note')}${fresh ? '' : one.fresh || one.gone ? `, ${one.fresh} new or changed, ${one.gone} gone` : ', nothing new'}.`, ...notRead(one));
  say(howISearch(model));
  return 0;
}
