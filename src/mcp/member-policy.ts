/**
 * What a member token may do on /mcp ("Connect my AI", src/connect/): the token is pinned to its company space, and scope 'read' (the
 * default) reaches only tools that are marked readOnly in the tool registry (RuntimeMcpToolManifest.readOnly; a plugin tool counts only
 * when it says `readOnly: true`, so an unclassified tool is refused). The master token and paired oracles pass through untouched.
 */
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { isReadAction } from '../arra/read-actions.ts';

type Extra = { authInfo?: { clientId?: string; extra?: Record<string, unknown> } } | undefined;
export interface MemberCall { login: string; tenant: string; scope: 'read' | 'write' }

/** The member behind this request (set by the bearer verifier, src/mcp/http-auth.ts), else null. */
export function memberOf(extra: Extra): MemberCall | null {
  const id = extra?.authInfo?.clientId;
  const info = extra?.authInfo?.extra;
  if (!id?.startsWith('member:') || typeof info?.tenant !== 'string') return null;
  return { login: id.slice(7), tenant: info.tenant, scope: info.scope === 'write' ? 'write' : 'read' };
}

/** The company space a member is pinned to: it beats the X-Oracle-Tenant header and any tenant argument. */
export const memberTenant = (extra: Extra): string | undefined => memberOf(extra)?.tenant;

/** Tools that administer the SHARED store (embedders, collection config, the check of its files against its rows): no member token sees or runs them, whatever its scope (#3383). */
export const STORE_ADMIN_TOOLS: ReadonlySet<string> = new Set(['oracle_vector_set', 'oracle_vector_test', 'oracle_verify']);

/**
 * Tools that write store-wide state (the plugin set, the search indexes, the MCP tool switch, the menu, the tiers, the content types): no member token runs their write
 * side, whatever its scope. `list` and plain reads stay open. They call the route files in-process, so the HTTP gate never sees them.
 */
const SET_WRITES = ['enabled', 'config', 'reset'];
const ALWAYS_ADMIN = new Set(['oracle_plugin_install', 'oracle_plugin_uninstall', 'oracle_plugin_switch',
  'oracle_menu_set', 'oracle_tier_set', 'oracle_type_set']); // one menu, one tier list, one type registry for every space
export function isStoreWideWrite(name: string | undefined, args?: Record<string, unknown>): boolean {
  if (!name) return false;
  if (ALWAYS_ADMIN.has(name)) return true;
  if (name === 'oracle_tier_resolve') return args?.dry_run === false; // as the route: a dry run only counts
  if (name === 'oracle_plugin_index') return args?.action !== 'list';
  if (name === 'oracle_tools') return args?.action !== 'list';
  if (name === 'oracle_plugin_set') return SET_WRITES.some((key) => !!args && key in args);
  return false;
}

/** A read token neither sees nor runs a tool that is not read-only; no member sees a store-admin tool. */
export function memberSees(extra: Extra, tool: Pick<RuntimeMcpToolManifest, 'readOnly'> & { name?: string }): boolean {
  const member = memberOf(extra);
  if (member && tool.name && (STORE_ADMIN_TOOLS.has(tool.name) || tool.name === 'oracle_hub')) return false;
  return !member || member.scope === 'write' || tool.readOnly === true;
}

/**
 * The two tools that take an action. A member reads through oracle_vault (src/arra/read-actions.ts); every other action of it is the owner's, whatever the
 * token's scope, and so is all of oracle_hub: its reads name machines, addresses and invites.
 */
const memberMayAct = (name: string, args: unknown): boolean => (name === 'oracle_vault' ? isReadAction('vault', args) : name !== 'oracle_hub');

export function memberRefusal(extra: Extra, tool: Pick<RuntimeMcpToolManifest, 'name' | 'readOnly'>, args?: Record<string, unknown>): string | undefined {
  if (memberOf(extra) && !memberMayAct(tool.name, args)) return `Error: Tool "${tool.name}" action "${String(args?.action)}" needs the owner of this Oracle (the master token); a member token cannot run it.`;
  if (memberOf(extra) && isStoreWideWrite(tool.name, args)) return `Error: Tool "${tool.name}" changes the whole server (plugins, indexes, MCP tools, menu, tiers, types) and needs the master token; a member token cannot run it.`;
  if (memberSees(extra, tool)) return undefined;
  if (STORE_ADMIN_TOOLS.has(tool.name)) return `Error: Tool "${tool.name}" is admin only (master token): it works on the shared store, not on your space.`;
  return `Error: Tool "${tool.name}" changes data and your token is read-only. Ask a Studio admin to switch it to write (Studio > Connect).`;
}
