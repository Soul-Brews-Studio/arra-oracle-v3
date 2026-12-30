/**
 * The line that gives an own arra to an agent. It names the folder, though `arra mcp` alone means the same where there is no other arra: with the folder it
 * holds wherever the agent is started, also in a project that names a server or a database of its own.
 */
import { typed } from './say.ts';

export function agentLine({ root, apart }: { root: string; apart: boolean }): string {
  const serve = `arra mcp ${typed(root)}`, name = apart ? 'my-arra' : 'arra'; // the other arra of this machine may have the short name already
  return Bun.which('claude') ? `For Claude Code: claude mcp add --scope user ${name} -- ${serve}` : `For an agent that speaks MCP: ${serve}`;
}
