/**
 * A made-up second program for tests of src/own/agent-front.ts. It writes down what it begins (LOG), leaves after so many ms without a question (QUIET), and
 * does what the question says: `die` in the middle of it, `slow` until the file OPEN is there, else answer. SAYS: it does not start, for that reason.
 */
import fs from 'node:fs';

const { LOG = '', QUIET = '50', OPEN = '', SAYS } = process.env;
const note = (line: string) => fs.appendFileSync(LOG, `${line}\n`), out = (said: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...said })}\n`);
note(`start ${process.pid}`);
if (SAYS) { console.error(SAYS); process.exit(1); }

let rest = '', over = false, busy = 0, quiet: Timer | undefined;
const leave = () => { if (!busy) process.exit(0); };
const leaveSoon = () => { clearTimeout(quiet); quiet = setTimeout(leave, over ? 0 : Number(QUIET)); };
async function hear({ id, method, params }: { id?: number; method: string; params?: { name?: string; clientInfo?: { name: string } } }) {
  if (method === 'initialize') { note(`hello ${params?.clientInfo?.name}`); out({ id, result: { instructions: 'made up' } }); }
  if (method === 'notifications/initialized') note('ready');
  if (method === 'tools/call') {
    busy++;
    note(`begin ${id}`);
    if (params?.name === 'die') process.kill(process.pid, 'SIGKILL');
    if (params?.name === 'slow') while (!fs.existsSync(OPEN)) await Bun.sleep(5);
    out({ id, result: { content: [{ type: 'text', text: `${params?.name} ${id}` }] } });
    busy--;
  }
  leaveSoon();
}
process.stdin.on('data', (part) => {
  const lines = (rest + part).split('\n');
  rest = lines.pop()!;
  for (const line of lines) void hear(JSON.parse(line));
});
process.stdin.on('end', () => { over = true; leaveSoon(); });
