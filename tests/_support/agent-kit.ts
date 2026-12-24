/** An agent for tests: it speaks MCP over the input and output of a program, as Claude Code does, and goes away at the end. */
type Program = Bun.Subprocess<'pipe', 'pipe', 'pipe'>;
interface Answer { id?: number; result?: { tools?: Array<{ name: string }>; content?: Array<{ text?: string }> }; error?: { message: string } }

export interface Heard {
  tools: string[];
  /** What each call was answered, in the order of the calls. */
  answers: string[];
  code: number;
  /** What the program wrote on stderr: the only place beside the answers. */
  log: string;
}

/** A line on stdout that is no message breaks an agent: here it breaks the test. */
async function* messages(output: ReadableStream<Uint8Array>): AsyncGenerator<Answer> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of output) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as Answer;
  }
}

/** Calls the tools one after the other. `code` is what the program ends with when the agent has gone. */
export async function asAgent(program: Program, calls: Array<[tool: string, args: object]> = []): Promise<Heard> {
  const log = new Response(program.stderr).text(), heard = messages(program.stdout), late = setTimeout(() => program.kill(), 20_000);
  let id = 0;
  const say = (message: object) => { program.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`); program.stdin.flush(); };
  async function ask(method: string, params: object = {}): Promise<Answer> {
    const mine = ++id;
    say({ id: mine, method, params });
    for (;;) {
      const { value, done } = await heard.next();
      if (done) throw new Error(`the program ended before it answered ${method}:\n${await log}`);
      if (value.id === mine) return value;
    }
  }
  await ask('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  say({ method: 'notifications/initialized' });
  const tools = (await ask('tools/list')).result?.tools?.map((tool) => tool.name) ?? [], answers: string[] = [];
  for (const [name, args] of calls) {
    const { result, error } = await ask('tools/call', { name, arguments: args });
    answers.push(error?.message ?? result?.content?.map((one) => one.text ?? '').join('\n') ?? '');
  }
  program.stdin.end();
  const code = await program.exited;
  clearTimeout(late);
  return { tools, answers, code, log: await log };
}
