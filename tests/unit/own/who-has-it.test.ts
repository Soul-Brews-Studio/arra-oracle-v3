/** Who has the index open, by the name a person knows: the agent and not its `arra mcp`, the app and not a part of it, the script and not what runs it. */
import { expect, test } from 'bun:test';
import { openIn } from '@/own/who-has-it.ts';

/** As `ps` shows them. */
const PROGRAMS: Record<number, [startedBy: number, file: string, words: string]> = {
  10: [1, 'claude', 'claude --resume'],
  11: [10, 'bun', 'bun /Users/me/.bun/bin/arra mcp /Users/me/arra'],
  12: [11, 'bun', 'bun /Users/me/lib/cli/src/commands/own-agent.ts mcp /Users/me/arra'],
  20: [1, '/Applications/Cursor.app/Contents/MacOS/Cursor', '/Applications/Cursor.app/Contents/MacOS/Cursor'],
  21: [20, '/Applications/Cursor.app/Contents/Frameworks/Cursor Helper (Plugin).app/Contents/MacOS/Cursor Helper (Plugin)', 'Cursor Helper (Plugin)'],
  22: [21, '/bin/sh', '/bin/sh -c arra mcp'],
  23: [22, '/Users/me/.bun/bin/bun', '/Users/me/.bun/bin/bun /Users/me/code/arra-oracle-v3/cli/src/cli.ts mcp --read-only'],
  30: [1, 'node', 'node --max-old-space-size=8192 /opt/homebrew/bin/gemini'],
  31: [30, 'bun', 'bun /Users/me/.bun/bin/arra mcp'],
  40: [1, 'bun', 'bun /Users/me/.bun/bin/arra mcp'],
  50: [51, 'bun', 'bun /Users/me/.bun/bin/arra what is mcp'],
  51: [1, '-zsh', '-zsh'],
  60: [1, '/Applications/DB Browser for SQLite.app/Contents/MacOS/DB Browser for SQLite', 'DB Browser for SQLite'],
  80: [10, '/opt/homebrew/bin/bun.exe', '/opt/homebrew/bin/bun.exe /Users/me/.bun/bin/arra mcp'],
  70: [51, 'restic', 'restic backup /Users/me/arra'],
};
const has = (...holders: number[]) => openIn('/Users/me/arra/.arra/oracle.db', (...program) => {
  if (program[0] === 'lsof') return holders.join('\n');
  const [startedBy, file, words] = PROGRAMS[Number(program.at(-1))] ?? [];
  if (!words) return ''; // `ps` knows no such process
  return program.includes('args=') ? words : `${startedBy} ${file}`;
});

const LINES: Array<[holders: number[], line: string]> = [
  [[11], 'My index is open in claude (arra mcp, process 11). Quit it, or end only arra there (kill 11), and type this again.'],
  [[23], 'My index is open in Cursor (arra mcp, process 23). Quit it, or end only arra there (kill 23), and type this again.'],
  [[31], 'My index is open in gemini (arra mcp, process 31). Quit it, or end only arra there (kill 31), and type this again.'],
  [[40], 'My index is open in an agent (arra mcp, process 40). Quit it, or end only arra there (kill 40), and type this again.'], // the agent itself is gone
  [[50], 'My index is open in another window of arra (process 50). Quit it, or end only arra there (kill 50), and type this again.'],
  [[60], 'My index is open in DB Browser for SQLite (process 60). Quit it, and type this again.'],
  [[11, 99], 'My index is open in claude (arra mcp, process 11). Quit it, or end only arra there (kill 11), and type this again.'], // 99 has ended meanwhile
  [[80], 'My index is open in claude (arra mcp, process 80). Quit it, or end only arra there (kill 80), and type this again.'], // as npm installs bun
  [[70], 'My index is open in restic (process 70). Quit it, and type this again.'],
  [[11, 23], 'My index is open in claude (arra mcp, process 11) and Cursor (arra mcp, process 23). '
    + 'Quit them, or end only arra there (kill 11 23), and type this again.'],
  [[12, 11], 'My index is open in claude (arra mcp, process 12) and claude (arra mcp, process 11). '
    + 'Quit them, or end only arra there (kill 12 11), and type this again.'],
  [[11, 60], 'My index is open in claude (arra mcp, process 11) and DB Browser for SQLite (process 60). Quit them, and type this again.'],
  [[], 'Another program has my index open: an agent (arra mcp), or another window of arra. Quit it, and type this again.'], // nobody can say
];
test.each(LINES)('%p', (holders, line) => { expect(has(...holders)).toEqual({ said: line, soon: !holders.length }); });

test('an agent that asks something just now leaves soon', () => {
  expect(has(12)).toEqual({ said: 'My index is open for claude (arra mcp, process 12), which is asking me something. Type this again in a moment.', soon: true });
});

test('one that ended between the two questions has let go: it is asked again, and nobody is refused', () => { expect(has(99).soon).toBe(true); });

test('this process is not meant', () => { expect(has(process.pid).said).toStartWith('Another program has my index open'); });
