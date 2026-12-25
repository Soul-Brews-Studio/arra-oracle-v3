/** An agent's program, for tests: starts `arra mcp` in a home of its own (own-arra-kit.ts) and calls its tools, as Claude and others do. */
import type { Options, OwnArra } from './own-arra-kit.ts';

export interface Agent {
  /** What the server says of itself, for the agent. */
  hello: string;
  tools(): Promise<Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>>;
  call(tool: string, given?: Record<string, unknown>): Promise<{ text: string; wrong: boolean }>;
  /** Closes the input, as a program that ends does, and gives the exit code. */
  end(): Promise<number>;
}

export async function agentOf(here: OwnArra, words: string[] = [], options: Options = {}): Promise<Agent> {
  const run = here.start(['mcp', ...words], options), reader = run.stdout.pipeThrough(new TextDecoderStream() as never).getReader() as ReadableStreamDefaultReader<string>;
  const answers = new Map<number, { result?: any; error?: { message: string } }>();
  let rest = '', id = 0, reading: Promise<void> | undefined;
  const more = () => (reading ??= reader.read().then(async ({ value, done }) => {
    reading = undefined;
    if (done) throw new Error(`arra mcp ended: ${await new Response(run.stderr).text()}`);
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines.filter(Boolean)) { const one = JSON.parse(line) as { id?: number }; if (one.id !== undefined) answers.set(one.id, one); } // a line that is no JSON breaks an agent's program too
  }));
  async function send(method: string, params: unknown) {
    const mine = ++id;
    run.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: mine, method, params })}\n`);
    run.stdin.flush();
    while (!answers.has(mine)) await more();
    const { result, error } = answers.get(mine)!;
    if (error) throw new Error(error.message);
    return result;
  }
  const { instructions = '' } = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  run.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  return {
    hello: instructions,
    tools: async () => (await send('tools/list', {})).tools,
    async call(name, given = {}) { const { content, isError } = await send('tools/call', { name, arguments: given }); return { text: content.map((part: { text: string }) => part.text).join('\n'), wrong: !!isError }; },
    async end() { run.stdin.end(); return run.exited; },
  };
}
