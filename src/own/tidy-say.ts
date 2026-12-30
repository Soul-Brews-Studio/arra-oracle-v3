/**
 * `arra again --tidy`: the indexes of before, all but the one that --back would take, go to the Trash. Typed by a person, who sees first what would go and how big it is,
 * and says yes. Nothing is removed here: where there is no Trash it says where they lie, and what a person can type.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { takeTurn } from './at-work.ts';
import { allPutAside, mb, oldDir, sizeOf, type OldIndex } from './old-indexes.ts';
import { at, count, isPerson, say, typed } from './say.ts';
import { soundIndex } from './sound-index.ts';
import { trouble } from './trouble.ts';

export const TIDY = 'arra again --tidy';

/** The Trash of the person at this Mac, when it is on the same disk: only then is moving no copying. Over ssh a Mac does not let a program into it. */
function trash(dir: string): string | null {
  const place = path.join(process.env.HOME || os.homedir(), '.Trash');
  if (process.platform !== 'darwin' || process.env.SSH_CONNECTION) return null;
  try { return fs.statSync(place).dev === fs.statSync(dir).dev ? place : null; } catch { return null; }
}

/** Under a name that says what it is, and that nothing there has. */
function moveTo(place: string, old: string): void {
  for (let n = 1; ; n++) {
    const there = path.join(place, `arra index ${path.basename(old)}${n > 1 ? ` (${n})` : ''}`);
    if (fs.lstatSync(there, { throwIfNoEntry: false })) continue;
    return fs.renameSync(old, there);
  }
}

const sizeOfAll = (all: OldIndex[]) => mb(all.reduce((sum, one) => sum + sizeOf(one.at), 0));
const byHand = (all: OldIndex[]) => ['To remove them yourself, for good:', `   rm -r ${all.map((one) => typed(one.at)).join(' ')}`];

async function saysYes(): Promise<boolean> {
  const ask = createInterface({ input: process.stdin, output: process.stdout }), closed = new Promise<string>((done) => { ask.once('close', () => done('')); });
  try { return /^\s*(?:y|yes|ใช่|เอา)\s*$/i.test(await Promise.race([ask.question('Move them to the Trash? (yes/no) '), closed])); } finally { ask.close(); }
}

export async function tidyCommand(dataDir: string): Promise<number> {
  let endTurn = () => {}, moved = 0;
  try {
    endTurn = takeTurn(dataDir); // no start-over begins or changes places meanwhile
    const all = allPutAside(dataDir);
    if (all.length && isPerson()) say('I look whether the newest one is sound. A big one takes a moment.');
    const keep = soundIndex(dataDir), spare = all.filter((one) => one.at !== keep?.at);
    if (all.length && !keep) {
      say(`None of what lies in ${at(oldDir(dataDir))} is sound (${count(all.length, 'index', 'indexes')}, ${sizeOfAll(all)}), so I moved nothing.`);
      return 1;
    }
    const kept = keep ? [`I keep the newest sound one, for arra again --back: ${at(keep.at)} (${mb(sizeOf(keep.at))})`] : [];
    if (!spare.length) {
      say('There is no older index to move away.', ...kept);
      return 0;
    }
    say(`${count(spare.length, 'index', 'indexes')} of before that you hardly need, ${sizeOfAll(spare)} together, in ${at(oldDir(dataDir))}:`,
      ...spare.map((one) => `   ${path.basename(one.at)}  ${mb(sizeOf(one.at))}`), ...kept);
    const place = trash(dataDir);
    if (!place) {
      say('I find no Trash here that I can use, so I moved nothing.', ...byHand(spare));
      return 1;
    }
    if (!isPerson()) {
      say(`I moved nothing: that is for a person to say, at a terminal. There: ${TIDY}`);
      return 1;
    }
    if (!await saysYes()) {
      say('I moved nothing.');
      return 1;
    }
    for (const one of spare) { moveTo(place, one.at); moved++; }
    say(`Moved to the Trash: ${count(moved, 'index', 'indexes')}. The disk has the room again when you empty the Trash.`);
    return 0;
  } catch (error) {
    say(moved ? `I moved ${count(moved, 'index', 'indexes')} to the Trash, and no more. ${trouble(error)}` : `I moved nothing. ${trouble(error)}`);
    return 1;
  } finally { endTurn(); }
}
