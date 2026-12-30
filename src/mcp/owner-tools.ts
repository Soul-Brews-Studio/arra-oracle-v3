/**
 * Plugin tools only the owner of this server may call: stdio (the operator's own process) or the master token on /mcp. A member token
 * and a paired oracle neither see nor run them, whatever their scope. Which tools: the same marks as the plugin's routes
 * (src/plugins/master-only.ts, or `"masterOnly": true` on the tool), and those that read session transcripts (session-files-policy.ts).
 */
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { memberOf } from './member-policy.ts';
import { peerOf } from './peer-policy.ts';
import { isSessionTool, readsSessions, sessionsRefusal } from './session-files-policy.ts';

type Extra = Parameters<typeof memberOf>[0];
type Tool = Pick<RuntimeMcpToolManifest, 'name' | 'masterOnly'>;

/** A caller that is somebody else: a member of a space, or a paired oracle. */
export const isGuest = (extra: Extra): boolean => !!memberOf(extra) || !!peerOf(extra);

export const ownerToolSeen = (extra: Extra, tool: Tool): boolean => !isGuest(extra) || !(tool.masterOnly || isSessionTool(tool.name));

export function ownerToolRefusal(extra: Extra, tool: Tool, args?: Record<string, unknown>): string | undefined {
  if (!isGuest(extra)) return undefined;
  if (tool.masterOnly) return `Error: Tool "${tool.name}" is for the owner of this Oracle (the master token): it reads or runs something on the machine. A member token or a paired oracle cannot call it.`;
  return readsSessions(tool.name, args) ? sessionsRefusal(tool.name) : undefined;
}
