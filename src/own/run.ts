/** What an own arra does with what was typed. One function for the command line and for the prompt; what is said stands in the `*-say.ts` beside each thing. */
import path from 'node:path';
import { guard } from './app.ts';
import { hear, PACKED, type Heard } from './hear.ts';
import { at, say, typed } from './say.ts';

/** The number is the exit code: 0 done, 1 not done or not found. */
export async function run(heard: Heard): Promise<number> {
  if (heard.do !== 'pack' && heard.do !== 'tell') await guard(); // a pack opens no index; what is told is a file first, and only then the index is asked
  switch (heard.do) {
    case 'state': return (await import('./read-say.ts')).stateCommand();
    case 'read': return (await import('./read-say.ts')).readCommand(heard.at);
    case 'ask': return (await import('./ask-say.ts')).askCommand(heard.text);
    case 'tell': return (await import('./tell-say.ts')).tellCommand(heard.text);
    case 'forget that': return (await import('./forget-say.ts')).forgetThatCommand();
    case 'forget': return (await import('./forget-say.ts')).forgetCommand(heard.at);
    case 'take': return (await import('./pack-say.ts')).takeCommand(heard.at);
    case 'pack': return (await import('./pack-say.ts')).packCommand(heard.at);
    case 'help': return (await import('./start-page.ts')).helpPage();
    case 'friend': return (await import('./friend/measure.ts')).friendCommand();
    case 'missing': say(`There is no ${heard.at.endsWith(PACKED) ? 'file' : 'folder'} ${at(heard.at)}.`); return 1;
    case 'one file': say(`I read folders. That file lies in ${at(path.dirname(heard.at))}:`, `   arra ${typed(path.dirname(heard.at))}`); return 1;
    case 'again': return 1; // not here: again-say.ts, before anything is open
  }
}

/** Each line is heard as the words after `arra`. An empty one, or the end of the input, leaves. */
export async function promptLoop(): Promise<'again' | undefined> {
  const { createInterface } = await import('node:readline');
  const input = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  input.prompt();
  for await (const line of input) {
    const said = line.trim().replace(/^arra\s+/, '').replace(/^"(.*)"$/s, '$1');
    if (!said) break;
    const heard = hear(said);
    if (heard.do === 'again') { input.close(); return 'again'; }
    try { await run(heard); } catch (error) { say(error instanceof Error ? error.message : String(error)); }
    input.prompt();
  }
  input.close();
}
