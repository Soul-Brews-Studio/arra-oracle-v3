/**
 * Creating a space is an admin act (#3388), on /mcp. The fetch gate (src/middleware/space-create.ts) decides by the
 * X-Oracle-Tenant header; a member token ("Connect my AI") is pinned to its own space whatever the header says, so it
 * is decided here, per tool call. A member is never an admin: when its space is not one this server knows (an invite
 * made for a space nobody created, a space whose row and config entry are gone), it reads (and finds nothing) but no
 * tool that writes runs for it, so its first note cannot create the space. A tool that says it is read-only still runs,
 * inside the mark of src/middleware/space-create-context.ts: if it stores through the plugin host after all, that is refused.
 *
 * Not decided here: the master token (it is the admin), a paired oracle's token (it writes this server's own space,
 * which the operator's ORACLE_TENANT_ID names), and stdio (no HTTP request: the operator's own process).
 */
import { unknownSpaceReason } from '../middleware/space-create.ts';
import { withNewSpaceRefused } from '../middleware/space-create-context.ts';
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { memberOf, memberRefusal } from './member-policy.ts';
import { ownerToolRefusal } from './owner-tools.ts';

type Extra = Parameters<typeof memberOf>[0];

/** Why this member's space takes no write, or null: not a member, or a member of a space this server knows. */
export function memberSpaceReason(extra: Extra, reason: typeof unknownSpaceReason = unknownSpaceReason): string | null {
  const member = memberOf(extra);
  return member ? reason(member.tenant) : null;
}

/** The owner's tools (owner-tools.ts), the member rules (src/mcp/member-policy.ts), then: a tool that is not read-only is refused in a space that does not exist. */
export function memberCallRefusal(extra: Extra, tool: Pick<RuntimeMcpToolManifest, 'name' | 'readOnly' | 'masterOnly'>, args?: Record<string, unknown>): string | undefined {
  const refused = ownerToolRefusal(extra, tool, args) ?? memberRefusal(extra, tool, args);
  if (refused || tool.readOnly === true) return refused;
  const reason = memberSpaceReason(extra);
  return reason ? `Error: Tool "${tool.name}" changes data: ${reason}.` : undefined;
}

/** Run a tool call: for a member whose space does not exist, as a request that may not create that space. */
export function inMemberSpace<T>(extra: Extra, run: () => T): T {
  const member = memberOf(extra);
  const reason = member ? unknownSpaceReason(member.tenant) : null;
  return member && reason ? withNewSpaceRefused(member.tenant, reason, run) : run();
}
