/**
 * The inner half of `arra friend`: a process whose arra is a made-up one (made-up-arra.ts). It does one step with one life and prints what it found as JSON
 * in its last line. The parts of the arra are loaded only here inside, because `again` has to run before anything opens the index.
 */
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { askAll, type Asked } from './asking.ts';
import { questionsOf, questionsOfTold, splitNotes, type Life, type Question } from './lives.ts';
import type { Step } from './made-up-arra.ts';

/** As every command does it: first a look at the folders, then the question. Unlogged, so that no question changes the order for the next one. */
async function asker() {
  const { ask } = await import('../ask.ts'), { quietly } = await import('../app.ts');
  const { readWhatIsNew } = await import('../up-to-date.ts'), { unlogged } = await import('@/server/logging.ts');
  return { look: () => quietly(() => readWhatIsNew()), ask: (question: string) => quietly(() => unlogged(() => ask(question))) };
}

async function askNow(life: Life, questions: Question[]): Promise<Asked[]> {
  const { look, ask } = await asker();
  await look();
  return askAll(life, questions, ask);
}

/** How long a person waits at the prompt. Not counted: the first question, which opens the index. */
const TIMED = 20;
async function timesAtThePrompt(questions: Question[]): Promise<number[]> {
  const { look, ask } = await asker(), out: number[] = [], every = Math.max(1, Math.floor(questions.length / TIMED));
  await ask('hello');
  for (const { q } of questions.filter((_, n) => n % every === 0).slice(0, TIMED)) {
    const started = performance.now();
    await look();
    await ask(q);
    out.push(performance.now() - started);
  }
  return out;
}

const STEPS: Record<Step, (life: Life) => Promise<Asked[] | number[]>> = {
  async tell(life) {
    const { look } = await asker(), { tell } = await import('../tell.ts');
    await look(); // the folder with the older notes
    for (const { text } of splitNotes(life).told) await tell(text);
    return askNow(life, questionsOfTold(life));
  },
  ask: (life) => askNow(life, questionsOf(life)),
  async again(life) {
    const { againCommand } = await import('../again-say.ts');
    if (await againCommand(ORACLE_DATA_DIR, REPO_ROOT)) throw new Error('arra again did not work');
    return askNow(life, questionsOfTold(life));
  },
  prompt: (life) => timesAtThePrompt(questionsOf(life)),
};

if (import.meta.main) {
  const [, , step, life] = process.argv as [string, string, Step, Life];
  try { console.log(JSON.stringify(await STEPS[step](life))); } catch (error) {
    console.error(error instanceof Error ? error.message : String(error)); // the last line is what the page says of this life
    process.exit(2);
  }
}
