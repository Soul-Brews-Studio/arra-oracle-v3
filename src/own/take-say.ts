/** What a person reads when notes from another machine were taken: what is new, what is there now, and what stayed behind. */
import { REPO_ROOT } from '@/config.ts';
import { NotTaken } from './arrived.ts';
import { onOneLine } from './left-out.ts';
import { readNow, whenFree } from './read-say.ts';
import { at, count, say } from './say.ts';
import { take, type Taken } from './take.ts';

/** `300 new, 10 already here, 2 changed on m5`: only what there is. */
function parts({ machine, fresh, same, changed, older, beside }: Taken): string {
  const said: Array<[number, string]> = [
    [fresh, 'new'], [same, 'already here'], [changed, `changed on ${machine}`], [beside.length, `changed on ${machine} and here`],
    [older, 'older than what is here'],
  ];
  return said.filter(([n]) => n).map(([n, what]) => `${n.toLocaleString('en-US')} ${what}`).join(', ');
}

/** What a person has to know about some of them, a line for each thing. */
function details({ machine, changed, older, beside, renamed, aside, missing }: Taken): string[] {
  const like = (names: string[]) => (names.length === 1 ? `: ${names[0]}` : `, like ${names[0]}`), one = missing === 1;
  return [
    aside && `${changed === 1 ? 'The older one is' : 'The older ones are'} kept in ${at(aside)}`,
    beside.length && `Where you changed one too, yours stays and the one from ${machine} lies beside it${like(beside)}`,
    older && 'This file was packed before the one I took last, so what is here stays as it is.',
    renamed.length && `${count(renamed.length, 'note')} got another name: for the disk of a Mac theirs is one that another note has${like(renamed)}`,
    missing && `${count(missing, 'note')} from before ${one ? 'is' : 'are'} not in this file any more. ${one ? 'It stays' : 'They stay'} here.`,
  ].filter((line) => typeof line === 'string').map(onOneLine);
}

export async function takeCommand(file: string): Promise<number> {
  let got: Taken;
  try { got = await whenFree(() => take(file)); } catch (error) {
    if (!(error instanceof NotTaken)) throw error;
    say(error.message);
    return 1;
  }
  say(`${count(got.notes, 'note')} from ${got.machine}: ${parts(got)}.`, ...details(got).map((line) => `   ${line}`));
  const read = await readNow(REPO_ROOT), stayed = got.leftOut.map(onOneLine).join(', ');
  say(`They lie in ${at(got.folder)}.${read ? ` With them I know ${count(read.folders.reduce((sum, one) => sum + one.files, 0), 'note')} now.` : ''}`);
  const unread = read?.folders.find((one) => one.folder === REPO_ROOT)?.news.lines(REPO_ROOT) ?? [];
  if (unread.length) say('Not read:', ...unread.map((line) => `   ${line}`));
  say(stayed ? `Stayed on ${got.machine}: ${stayed}, and what is private.` : `Nothing stayed on ${got.machine} but what is private.`);
  if (read) say(read.searching);
  return read ? 0 : 1;
}
