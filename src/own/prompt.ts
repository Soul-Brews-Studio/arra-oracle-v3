/**
 * The prompt of `arra`: it reads lines, and nothing else. Each line is worked on by a process of its own (`work`), so Ctrl-C stops that work and not the
 * prompt, `again` finds nobody here who holds the index open, and no fault of the work can take the window along. What was typed is kept in memory only.
 *
 * Several lines that are pasted are one text, and Enter sends it: after `remember` it becomes one note. A terminal says where a paste begins and ends when it
 * is asked to (\x1b[?2004h). From one that does not know this the lines come one by one, and each is heard by itself.
 */
import { createInterface } from 'node:readline';
import { faint, say } from './say.ts';

const MARK = '> ', MORE = '  ', LEAVE = /^(?:exit|quit|bye)$/i;
/** What a program's exit code is after Ctrl-C. */
const STOPPED = 130;

/** `work` gives the exit code. */
export async function prompt(work: (line: string) => Promise<number>): Promise<void> {
  const { stdin, stdout } = process, marksPastes = process.env.TERM !== 'dumb', lines: string[] = [];
  let pasting = false, onNewLine = false;
  say(faint('Ask me, or tell me something: remember ... (An empty line leaves.)'));
  if (marksPastes) stdout.write('\x1b[?2004h');
  const input = createInterface({ input: stdin, output: stdout, terminal: true, historySize: 200 });
  const wait = (mark = MARK) => { input.setPrompt(mark); input.prompt(); };

  async function hand(text: string): Promise<void> {
    const ignore = () => {};
    input.pause();
    stdin.setRawMode(false); // Ctrl-C is a signal now, and the work gets it
    process.on('SIGINT', ignore);
    const code = await work(text).finally(() => { process.off('SIGINT', ignore); stdin.setRawMode(true); });
    if (code === STOPPED) say('', 'Stopped. Your notes are untouched.');
    input.resume();
    wait();
  }

  stdin.on('keypress', (_letter, key?: { name?: string }) => {
    if (key?.name === 'paste-start') pasting = true;
    if (key?.name === 'paste-end') pasting = false;
  });
  input.on('line', (line) => {
    lines.push(line);
    if (pasting) return wait(MORE);
    const text = lines.splice(0).join('\n').trim();
    if (text && !LEAVE.test(text)) return void hand(text.replace(/^arra(?:\s+|$)/i, ''));
    onNewLine = true;
    input.close();
  });
  input.on('SIGINT', () => {
    if (!input.line && !lines.length) return input.close();
    lines.length = 0;
    for (const name of ['e', 'u']) input.write(null, { ctrl: true, name }); // to the end of the line, and away with what stands before it
    wait();
  });
  wait();
  await new Promise<void>((done) => { input.on('close', done); });
  stdout.write(`${onNewLine ? '' : '\n'}${marksPastes ? '\x1b[?2004l' : ''}`);
}
