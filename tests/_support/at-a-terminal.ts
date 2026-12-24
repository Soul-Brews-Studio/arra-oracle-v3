/**
 * A program at a terminal of its own: some things are only said to a person who sits there (`isPerson`, src/own/say.ts). Each line is typed as soon as the
 * screen shows what it waits for, so no test guesses how long a program takes.
 */
export interface Typing { /** What has to stand on the screen first, after everything that was waited for before. */ after: string; type: string }
export interface Screen { code: number; screen: string }

const LIMIT = 60_000;
/** Without colours and movements of the cursor. */
const plain = (text: string) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replaceAll('\r', '');

export async function atATerminal(command: string[], { cwd, env }: { cwd: string; env: Record<string, string> }, typing: Typing[] = []): Promise<Screen> {
  const letters = new TextDecoder(), waiting = [...typing];
  let screen = '', from = 0;
  const child = Bun.spawn(command, { cwd, env, timeout: LIMIT, terminal: { cols: 200, rows: 50, data(terminal, data) {
    screen += letters.decode(data, { stream: true });
    for (let at; waiting.length && (at = screen.indexOf(waiting[0]!.after, from)) >= 0;) {
      from = at + waiting[0]!.after.length;
      terminal.write(`${waiting.shift()!.type}\r`);
    }
  } } });
  const code = await child.exited;
  return { code, screen: plain(screen) };
}
