/**
 * The prompt of `arra`: it reads lines, and nothing else. Each line is worked on by a process of its own (`work`), so Ctrl-C stops that work and not the
 * prompt, `again` finds nobody here who holds the index open, and no fault of the work can take the window along. What was typed is kept in memory only.
 *
 * Several lines that are pasted are one text, and Enter sends it: after `remember` it becomes one note. A terminal says where a paste begins and ends when it
 * is asked to (\x1b[?2004h). From one that does not know this the lines come one by one, and each is heard by itself.
 */
import { createInterface } from 'node:readline';
import { faint, say } from './say.ts';

const MARK = '> ', MORE = '  ', LEAVE = /^(?:exit|quit|bye)?$/i;
type Work = (line: string) => Promise<number>;

/** What a program's exit code is after Ctrl-C. */
const STOPPED = 130;
/** Ctrl-C is a signal while the work runs, and the work gets it too: this program goes on. */
async function stoppable(work: Work, line: string): Promise<number> {
  const ignore = () => {};
  process.on('SIGINT', ignore);
  const code = await work(line);
  process.off('SIGINT', ignore);
  if (code === STOPPED) say('', 'Stopped. Your notes are untouched.');
  return code;
}

/** `work` gives the exit code. An empty line is the page that stands above the prompt: when that goes wrong there is no prompt, and its code is given. */
export async function prompt(work: Work): Promise<number> {
  const page = await stoppable(work, '');
  if (page !== 0 && page !== STOPPED) return page;
  const { stdin, stdout } = process, marksPastes = process.env.TERM !== 'dumb';
  /** Typed and not worked on yet; and the lines of a paste that has not been sent. */
  const texts: string[] = [], lines: string[] = [];
  let pasting = false, working = false, ended = false, typed = () => {};
  say(faint('Ask me, or tell me something: remember ... (An empty line leaves.)'));
  if (marksPastes) stdout.write('\x1b[?2004h');
  const input = createInterface({ input: stdin, output: stdout, terminal: true, historySize: 200 });
  const wait = (mark = MARK) => { input.setPrompt(mark); input.prompt(); };

  stdin.on('keypress', (_letter, key?: { name?: string }) => {
    if (key?.name === 'paste-start') pasting = true;
    if (key?.name === 'paste-end') pasting = false;
  });
  input.on('line', (line) => {
    lines.push(line);
    if (pasting) return wait(MORE);
    const text = lines.splice(0).join('\n').trim();
    if (text || !(working || texts.length)) texts.push(text); // an Enter too many, while there is work, means nothing
    typed();
  });
  input.on('SIGINT', () => {
    if (!input.line && !lines.length) return input.close();
    lines.length = 0;
    for (const name of ['e', 'u']) input.write(null, { ctrl: true, name }); // to the end of the line, and away with what stands before it
    wait();
  });
  input.on('close', () => { ended = true; texts.push(''); typed(); });

  async function hand(text: string): Promise<void> {
    working = true;
    input.pause();
    stdin.setRawMode(false);
    const code = await stoppable(work, text);
    stdin.setRawMode(true);
    input.resume();
    await Bun.sleep(20); // what was typed meanwhile arrives now
    working = false;
    if (code === STOPPED) texts.length = 0;
  }

  for (wait(); ;) {
    if (!texts.length) await new Promise<void>((done) => { typed = done; });
    const text = texts.shift()!;
    if (LEAVE.test(text)) break;
    await hand(text.replace(/^arra(?:\s+|$)/i, ''));
    if (texts.length) say(`${MARK}${texts[0]}`); else wait(); // what was typed meanwhile is shown again, above its answer
  }
  stdout.write(`${ended ? '\n' : ''}${marksPastes ? '\x1b[?2004l' : ''}`);
  input.close();
  return 0;
}
