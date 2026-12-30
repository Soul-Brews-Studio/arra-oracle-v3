/** What an own arra does with what was typed: one function for the command line and for the prompt. What is said stands in the `*-say.ts` beside each thing. */
import path from 'node:path';
import { agentLine } from './agent-line.ts';
import { guard } from './app.ts';
import type { Heard } from './hear.ts';
import { at, faint, say, typed } from './say.ts';

/** Without `help` and `again`: commands/own.ts does them, for they need no open index, or none that is open. */
export type Asked = Exclude<Heard, { do: 'help' | 'again' }>;
/** These open no index here. (`tell` does it itself, when what was told is a file.) */
const NO_INDEX = ['missing', 'small talk', 'one file', 'pack', 'tell'];

/** After what is said: nobody waits for it. */
async function thenKeepSmall(code: number): Promise<number> {
  await (await import('./keep-small.ts')).keepSmall();
  return code;
}

/** The number is the exit code: 0 done or answered, 1 not done or no note. */
export async function run(heard: Asked, arra: { root: string; apart: boolean }): Promise<number> {
  if (!NO_INDEX.includes(heard.do)) await guard();
  switch (heard.do) {
    case 'missing':
      say(`There is no ${path.extname(heard.at) ? 'file' : 'folder'} ${at(heard.at)}${path.extname(heard.at) ? ' on this machine' : ''}.`);
      return 1;
    case 'small talk':
      say('I am here. I know only notes: ask me about one, or tell me something to keep.', '   arra remember "The spare key is with Auntie Muai."');
      return 0;
    case 'one file':
      if (!/^\.(?:mdx?|txt)?$/i.test(path.extname(heard.at))) {
        say(`I cannot read ${at(heard.at)}: I read .md and .txt, and no pictures. Tell me in words what it shows:`, '   arra remember "..."');
        return 1;
      }
      say(`That is one file, and I read folders. It lies in ${at(path.dirname(heard.at))}:`, `   arra ${typed(path.dirname(heard.at))}`);
      return 1;
    case 'tell':
      if (!heard.text.trim()) {
        say('Say what I shall keep:', '   arra remember "The spare key is with Auntie Muai."');
        return 1;
      }
      return (await import('./tell-say.ts')).tellCommand(heard.text);
    case 'state': {
      const code = await (await import('./read-say.ts')).stateCommand();
      say(agentLine(arra), 'What else I can do: arra help');
      return thenKeepSmall(code);
    }
    case 'ask': {
      const code = await (await import('./ask-say.ts')).askCommand(heard.text);
      if (heard.near) say(faint(`(I took that for a question. There is also: arra ${heard.near})`));
      return code;
    }
    case 'read': return thenKeepSmall(await (await import('./read-say.ts')).readCommand(heard.at));
    case 'forget': return thenKeepSmall(await (await import('./forget-say.ts')).forgetCommand(heard.at));
    case 'forget that': return (await import('./forget-say.ts')).forgetThatCommand();
    case 'take':
    case 'pack': {
      if (typeof Bun.Archive !== 'function') throw new Error(`To pack and unpack I need a newer Bun than ${Bun.version}. Type: bun upgrade`);
      const { packCommand, takeCommand } = await import('./pack-say.ts');
      return heard.do === 'take' ? takeCommand(heard.at) : packCommand(heard.at);
    }
    case 'friend': {
      const friendCommand: (words?: string) => Promise<number> = (await import('./friend/measure.ts')).friendCommand;
      return friendCommand(heard.words);
    }
  }
}
