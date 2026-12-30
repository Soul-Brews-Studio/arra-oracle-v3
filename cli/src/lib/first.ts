/** The first thing the program loads. The modules after it need a Bun that can run them, a home and a folder to stand in, and read the environment. */
import fs from 'node:fs';
import { whyNot } from './can-i-run.ts';
import { enterOwnArra } from './name-arra.ts';
import { homeFolder } from './own-arra.ts';

/** `arra | head -2`: the reader has seen enough and is gone. That is no fault, and what was begun goes on to its end. */
const readerGone = (error: Error & { code?: string }) => { if (error.code !== 'EPIPE') throw error; };
process.stdout.on('error', readerGone);
process.stderr.on('error', readerGone);

const why = whyNot();
if (why) {
  console.error(why);
  process.exit(1);
}
try { process.cwd(); } catch { process.chdir(fs.existsSync(homeFolder()) ? homeFolder() : '/'); } // the folder you stood in was deleted
if (process.argv[2]?.toLowerCase() !== 'mcp') enterOwnArra(); // `arra mcp` chooses by itself (commands/mcp.ts)
