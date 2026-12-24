/** `arra mcp` on an own arra: four tools (agent-tools.ts), and a word about when to use them. `--all-tools` gives the long list of a server instead. */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import pkg from '../../package.json' with { type: 'json' };
import { routeConsoleLogToStderr } from '@/mcp/stdout-guard.ts';
import { look, TOOLS } from './agent-tools.ts';
import { askOwnArra, guard } from './app.ts';
import { folders, notesKnown } from './folders.ts';
import { notLongerThan } from './meaning.ts';
import { at, count } from './say.ts';

function whatItIs(readOnly: boolean): string {
  const read = folders().map(at), known = notesKnown(), from = `${read.slice(0, 6).join(', ')}${read.length > 6 ? ', ...' : ''}`;
  return [
    known ? `This is the memory of the user: ${count(known, 'note')} now, from ${from}.`
      : 'This is the memory of the user. It is empty still: `arra ~/notes`, typed at a terminal, gives it a folder of notes.',
    'When they ask about anything of their own (their life, work, people, places, plans, things, dates, numbers, what was decided), use `ask` first, before '
      + 'you answer from the talk so far and before you say that you do not know.',
    ...(readOnly ? [] : ['When they tell you something they will want again, or say "remember" or "จำไว้", keep it with `remember` and say so in a few '
      + 'words.']),
    'Answer in their language with what the notes say, and name the day when it matters. Of two notes that differ the newer one holds. When no note says it, '
      + 'say that: never make an answer out of a note about something else.',
  ].join('\n');
}

/** Connects and comes back; the process then lives as long as the agent's input is open, and ends when the last answer is out. */
export async function serveAgent({ readOnly = false }: { readOnly?: boolean } = {}): Promise<void> {
  routeConsoleLogToStderr(); // stdout belongs to the protocol
  notLongerThan();
  await guard();
  const tools = Object.entries(TOOLS).filter(([, tool]) => tool.reads || !readOnly);
  const server = new Server({ name: 'arra', version: pkg.version }, { capabilities: { tools: {} }, instructions: whatItIs(readOnly) });
  let running = 0, over = false;
  const leave = () => { if (over && !running) process.exit(0); };
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: tools.map(([name, { description, needs, input, reads }]) => ({
    name, description, inputSchema: { type: 'object' as const, properties: input, required: [needs] },
    annotations: { readOnlyHint: !!reads, destructiveHint: false },
  })) }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = tools.find(([name]) => name === params.name)?.[1];
    running++;
    try {
      if (!tool) throw new Error(`There is no tool ${params.name} here. I have: ${tools.map(([name]) => name).join(', ')}.`);
      return { content: [{ type: 'text' as const, text: await tool.does(params.arguments ?? {}) }] };
    } catch (error) {
      return { content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }], isError: true };
    } finally { running--; setTimeout(leave, 50); } // the answer is written after this
  });
  process.stdin.on('end', () => { over = true; leave(); });
  await server.connect(new StdioServerTransport());
  void look().then(() => askOwnArra('/api/v1/ping')).catch(() => {}); // the first question does not wait for the start
}
