/**
 * `arra friend`: how far can a person trust this arra? Made-up lives are told to throw-away arras that search as theirs does, closed, opened by another process
 * and asked, and asked once more after `arra again`. Then the person's own questions, and whether any note of theirs is lost. Every number is counted here and
 * now, and their own arra is the same before and after: the lives never come near it, and what is asked there is not logged.
 */
import { findEmbedder, modelInUse } from '../meaning.ts';
import { bringUpToDate, howISearch } from '../read-say.ts';
import { isPerson, say } from '../say.ts';
import type { Asked, Round } from './asking.ts';
import { LIFE_NAMES, questionsOf, type Life } from './lives.ts';
import { withMadeUpArras, type MadeUpArra } from './made-up-arra.ts';
import { report, type Failed, type Results } from './report.ts';

/** Lives at a time. More are not faster: the embedder answers one question after the other. */
const AT_ONCE = 3;
/** Whole commands that are timed, in the life with the longest notes. */
const COMMANDS = 5, TIMED: Life = 'old-house';

/** For the eye of a person who waits; it is gone when the page comes. */
const show = (line: string) => { if (isPerson()) process.stdout.write(`\r${line}\x1b[K`); };

async function timesIn(arra: MadeUpArra): Promise<Results['times']> {
  const prompt = await arra.step<number[]>('prompt'), command: number[] = [];
  for (const { q } of questionsOf(TIMED).slice(0, COMMANDS)) command.push(await arra.command(q));
  return { prompt, command };
}

const why = (error: unknown) => (error instanceof Error ? error.message : String(error));
type Measured = Pick<Results, 'rounds' | 'times'> & { failed: Failed[] };

/** Every life at its three moments. What fails is named with its reason; the other lives are counted, and of this one what came before. */
export async function measureLives(arraFor: (life: Life) => MadeUpArra): Promise<Measured> {
  const failed: Failed[] = [], rounds: Round[] = [], waiting = LIFE_NAMES.entries();
  let timed: MadeUpArra | undefined, done = 0;
  const next = async () => {
    for (const [n, life] of waiting) {
      show(`${done} of ${LIFE_NAMES.length} made-up lives told and asked`);
      try {
        const arra = arraFor(life), atOnce = await arra.step<Asked[]>('tell');
        rounds[n] = { life, atOnce, dayAfter: await arra.step('ask') };
        if (life === TIMED) timed = arra;
        rounds[n].afterAgain = await arra.step('again');
      } catch (error) { failed.push({ life, why: why(error), again: !!rounds[n] }); }
      done++;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  show('How long does one question take?');
  const times = timed && await timesIn(timed).catch(() => undefined); // alone, when nothing else is asked
  return { rounds: rounds.filter(Boolean), failed, times };
}

const FLAGS = ['--all', '--kept'];

export async function friendCommand(words = ''): Promise<number> {
  const said = words.toLowerCase().split(/\s+/).filter(Boolean), others = said.filter((word) => !FLAGS.includes(word)).join(' ');
  if (others === 'me') return (await import('./me.ts')).askMe();
  if (others) { say(`After "arra friend" I know: me, --all. Not: ${others}`); return 1; }
  await bringUpToDate(); // as before every answer: the person's own questions are asked of their notes as they are now
  const model = modelInUse(), unused = model ? null : await findEmbedder();
  let results: Measured;
  try { results = await withMadeUpArras(measureLives); } catch (error) { show(''); say(`I could not measure anything: ${why(error)}`); return 1; }
  show('Your own notes');
  const [{ askOwn }, { ownNotes }] = await Promise.all([import('./own-questions.ts'), import('./own-notes.ts')]);
  const own = await askOwn(), notes = await ownNotes();
  show('');
  say(...report({ ...results, how: howISearch(model), own, notes }, { all: said.includes('--all'), kept: said.includes('--kept') }));
  if (unused) say('', `An embedder runs on this machine (${unused.model}), and I do not use it yet. Type arra once, and measure again.`);
  return results.failed.length ? 1 : 0;
}
