/** What `arra again` prints. Beside run.ts, not in it: this must run before anything opens the database it puts aside. */
import path from 'node:path';
import { again } from './again.ts';
import { at, count, isPerson, say } from './say.ts';

export async function againCommand(dataDir: string, root: string): Promise<number> {
  const started = performance.now(), done = await again(dataDir, root, (line) => isPerson() && process.stdout.write(`\r${line}\x1b[K`));
  if (isPerson()) process.stdout.write('\r\x1b[K');
  say(done.whole ? `I threw the index away and read everything again: ${count(done.after, 'note')}, ${done.before.toLocaleString('en-US')} before, in ${((performance.now() - started) / 1000).toFixed(1)} s.` : `The index was damaged. I made a new one from the files: ${count(done.after, 'note')}.`,
    ...(done.missing.length ? [`   Not there any more: ${done.missing.slice(0, 3).join(', ')}${done.missing.length > 3 ? `, and ${done.missing.length - 3} more` : ''}. The old index still has them.`] : []),
    `   The old one is in ${at(done.aside)}. To go back:`, `   mv ${at(dataDir)} ${at(path.join(root, '.before', 'new'))} && mv ${at(done.aside)} ${at(dataDir)}`);
  return 0;
}
