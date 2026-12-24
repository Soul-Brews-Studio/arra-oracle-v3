/**
 * `arra friend <words>` as a program, for the tests: started in the folder of an own arra whose names stand in the environment. `--prompt` puts it below a
 * prompt that listens to the same keys and says what it heard, as the one of `arra` does.
 */
import { createInterface } from 'node:readline';
import { friendCommand } from '@/own/friend/measure.ts';

const words = process.argv.slice(2).join(' ');
if (words !== '--prompt') process.exit(await friendCommand(words));

const prompt = createInterface({ input: process.stdin, output: process.stdout, prompt: 'prompt> ' });
prompt.prompt();
for await (const line of prompt) {
  if (line === 'bye') break;
  console.log(`The prompt heard: ${line}`);
  if (line.startsWith('friend ')) console.log(`It gave ${await friendCommand(line.slice('friend '.length))}.`);
  prompt.prompt();
}
process.exit(0);
