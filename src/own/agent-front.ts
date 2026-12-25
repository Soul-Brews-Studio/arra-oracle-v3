/**
 * What an agent starts with `arra mcp` and leaves open all day. It opens nothing of the arra, it only passes lines on: a second program (agent.ts) does the
 * work while the agent asks, and leaves when it has been quiet for a moment. So agents that wait cost little, `arra again` is alone with the index, and the
 * next question finds what is there by then, also an index that was damaged and is whole again.
 *
 * Every second program is told first what the agent said at the start. One that left by itself had begun nothing: what reached it too late goes to the next
 * one. After any other end nobody knows how far it came, and the agent is told to ask again.
 */
type Id = string | number;
interface Message { id?: Id; method?: string; params?: { requestId?: Id } }

const INITIALIZED = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' });
/** One that did not even start is started again, so often in all. */
const TRIES = 3;

async function eachLine(from: ReadableStream<Uint8Array>, take: (line: string) => void): Promise<void> {
  let rest = '';
  for await (const part of from.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + part).split('\n');
    rest = lines.pop()!;
    for (const line of lines) if (line.trim()) take(line);
  }
}
function read(line: string): Message | null {
  try { const said: unknown = JSON.parse(line); return said && typeof said === 'object' ? said : null; } catch { return null; }
}

/** Passes on what comes in, until the input ends and the last answer is out. `program`: the second one, with its words. */
export async function waitForAgent(program: string[]): Promise<void> {
  /** Asked and not answered, in the order it came. */
  const open = new Map<Id, string>(), out = (line: string) => process.stdout.write(`${line}\n`);
  const answer = (id: Id, said: object) => out(JSON.stringify({ jsonrpc: '2.0', id, ...said }));
  let hello = '', greeted = false, over = false, work: Promise<void> | undefined;
  /** The one at work, from the moment it answers. */
  let second: { tell(line: string): void; end(): void } | undefined;

  /** One second program, from its start to its end. `did`: it answered something. `why`: what it said last, of an end that was none of its own. */
  async function once(): Promise<{ did: boolean; began: boolean; why?: string }> {
    const run = Bun.spawn(program, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' }), said: string[] = [];
    let began = false, did = false;
    const tell = (line: string) => { // it can have left just now: then what it was told stays open, and the next one gets it
      try { run.stdin.write(`${line}\n`); void Promise.resolve(run.stdin.flush()).catch(() => {}); } catch { /* the same */ }
    };
    const end = () => { void Promise.resolve(run.stdin.end()).catch(() => {}); };
    const hear = (line: string) => {
      const { id, method } = read(line) ?? {};
      if (began) {
        if (method || (id !== undefined && open.delete(id))) out(line); // what is not open any more was called off
        did = true;
        return;
      }
      began = true;
      if (greeted) tell(INITIALIZED); else { greeted = true; open.delete(id!); out(line); }
      for (const asked of open.values()) tell(asked);
      second = { tell, end };
      if (over) end();
    };
    tell(hello);
    const [,, code] = await Promise.all([eachLine(run.stdout, hear), eachLine(run.stderr, (line) => { said.push(line); console.error(line); }), run.exited]);
    second = undefined;
    return { did, began, ...((code !== 0 || !began) && { why: said.slice(-3).join('\n') || `${run.signalCode ?? `code ${code}`}` }) };
  }

  /** One after the other, until nothing is open. */
  async function untilAnswered(): Promise<void> {
    for (let failed = 0; open.size;) {
      const { did, began, why } = await once().catch((error: Error) => ({ did: false, began: false, why: error.message })); // `bun` itself is gone
      failed = did ? 0 : failed + 1;
      if (!began) await Bun.sleep(300); // an update is putting its files in place, perhaps
      if (!open.size || (failed < TRIES && (!began || why === undefined))) continue;
      const text = began ? 'Something ended me while I was at this. Ask the same once more.' : `I cannot start. ${why}`;
      for (const [id, line] of open) {
        answer(id, read(line)?.method === 'tools/call' ? { result: { content: [{ type: 'text', text }], isError: true } } : { error: { code: -32603, message: text } });
      }
      open.clear();
    }
  }

  await eachLine(Bun.stdin.stream(), (line) => {
    const { id, method, params } = read(line) ?? {};
    if (id === undefined || !method) { // nobody waits for an answer to it
      if (method === 'notifications/cancelled' && params?.requestId !== undefined) open.delete(params.requestId);
      return second?.tell(line);
    }
    if (method === 'ping') return void answer(id, { result: {} });
    if (method === 'initialize') hello = line;
    open.set(id, line);
    if (second) second.tell(line); else work ??= untilAnswered().finally(() => { work = undefined; });
  });
  over = true;
  second?.end();
  await work;
  await new Promise<void>((done) => { process.stdout.write('', () => done()); });
}
