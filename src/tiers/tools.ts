/**
 * A tier can bring its own MCP tool, `oracle_<verb>` (#3432): the rules for the name, the description and `said_by`.
 * Two places judge them. Setting a tier list refuses a changed `tool` with the reason (toolSetErrors). Listing skips a
 * saved one that breaks a rule, with one warning (tierTools): a saved list never shadows another tool.
 */
import { ALL_TOOL_NAMES } from '../config/tool-groups-core.ts';
import { pluginMcpToolNames, reservedMcpToolNames } from '../plugins/reserved-tools.ts';
import { defaultTiers } from './defaults.ts';
import type { Tier, TierTool } from './types.ts';

export const TOOL_VERB = /^[a-z][a-z0-9_]{1,30}$/;
export const TOOL_DESCRIPTION_MAX = 500;
export const tierToolName = (verb: string): string => `oracle_${verb}`;

/** Every name a tier's tool may not take: core's and the plugins'. */
export const takenToolNames = (): Set<string> => new Set([...ALL_TOOL_NAMES, ...reservedMcpToolNames(), ...pluginMcpToolNames()]);

const KEYS = ['verb', 'description', 'said_by'];

/** Controls (tab and newline aside), format and private-use characters, line separators and blank fillers: an agent reads text no person sees. */
const UNSEEN = /[^\P{Cc}\t\n]|[\p{Cf}\p{Co}\p{Zl}\p{Zp}\u034F\u115F\u1160\u3164\uFFA0\u{E0000}-\u{E0FFF}]/u;

export function toolShapeProblem(tool: unknown): string | null {
  if (!tool || typeof tool !== 'object' || Array.isArray(tool)) return 'tool must be an object {verb, description}';
  const { verb, description, said_by } = tool as Record<string, unknown>;
  const extra = Object.keys(tool).filter((key) => !KEYS.includes(key));
  if (extra.length) return `tool takes ${KEYS.join(', ')} only (got ${extra.join(', ')})`;
  if (typeof verb !== 'string' || !TOOL_VERB.test(verb)) return `tool.verb must match ${TOOL_VERB.source}`;
  if (typeof description !== 'string' || !description.trim() || description.length > TOOL_DESCRIPTION_MAX || UNSEEN.test(description)) {
    return `tool.description must be plain text of 1-${TOOL_DESCRIPTION_MAX} characters`;
  }
  if (said_by !== undefined && said_by !== 'required' && said_by !== 'optional') return 'tool.said_by must be "required" or "optional"';
  return null;
}

const verbOf = (tier: Tier): unknown => (tier.tool as { verb?: unknown } | undefined)?.verb;

const changedTool = (tier: Tier, before: readonly Tier[]): boolean => !!tier.tool && JSON.stringify(tier.tool) !== JSON.stringify(before.find((t) => t.key === tier.key)?.tool);

const switchedOn = (tier: Tier, before: readonly Tier[]): boolean => !!tier.tool && tier.enabled && before.find((t) => t.key === tier.key)?.enabled === false;

/** Does the new list add or change a tool that agents would be shown, or switch on a tier that brings one? */
export const publishesTool = (next: readonly Tier[], before: readonly Tier[]): boolean => next.some((tier) => changedTool(tier, before) || switchedOn(tier, before));

/** Why the new list may not be saved: judged for each `tool` that differs from the saved one, so an old bad value blocks no other edit. */
export function toolSetErrors(next: readonly Tier[], before: readonly Tier[], taken: ReadonlySet<string> = takenToolNames()): string[] {
  return next.flatMap((tier) => {
    if (!tier.tool || !changedTool(tier, before)) return [];
    const at = `tier "${tier.key}": `;
    const shape = toolShapeProblem(tier.tool);
    if (shape) return [at + shape];
    const name = tierToolName(tier.tool.verb);
    if (taken.has(name)) return [`${at}tool.verb "${tier.tool.verb}" would make ${name}, which is already a core or plugin tool`];
    const other = next.find((t) => t.key !== tier.key && verbOf(t) === tier.tool!.verb);
    return other ? [`${at}tool.verb "${tier.tool.verb}" is already the tool of tier "${other.key}"`] : [];
  });
}

const warned = new Set<string>();

/** The tiers whose tool may be served, switched on or not, in ladder order. */
export function tierTools(tiers: readonly Tier[], taken: ReadonlySet<string> = takenToolNames()): Array<Tier & { tool: TierTool }> {
  const used = new Set<string>();
  return tiers.filter((tier): tier is Tier & { tool: TierTool } => {
    if (!tier.tool) return false;
    let why = toolShapeProblem(tier.tool);
    if (!why) {
      const name = tierToolName(tier.tool.verb);
      why = taken.has(name) ? `${name} is already a core or plugin tool` : used.has(name) ? `${name} is already another tier's tool` : null;
      used.add(name);
    }
    if (!why) return true;
    const message = `[tiers] the tool of tier "${tier.key}" is not listed: ${why}`;
    if (!warned.has(message)) { warned.add(message); console.warn(message); }
    return false;
  });
}

/** What to tell the caller when no tier serves `oracle_<verb>` right now, with the exact call that fixes it. */
export function noTierToolMessage(tiers: readonly Tier[], verb: string): string {
  const name = tierToolName(verb);
  const say = (why: string, fix: object) => `Nothing was saved: ${why}. Ask an admin to run oracle_tier_set ${JSON.stringify(fix)}, then call ${name} again.`;
  const off = tiers.find((t) => verbOf(t) === verb && !t.enabled);
  if (off) return say(`the tier "${off.key}" is switched off`, { key: off.key, enabled: true });
  const shipped = defaultTiers().find((t) => t.tool?.verb === verb);
  if (!shipped) return `Nothing was saved: no memory tier brings the tool ${name}.`;
  const { key, label, search, fade, agents_only, tool } = shipped;
  const saved = tiers.find((t) => t.key === key);
  if (saved) return say(`the tier "${key}" ${saved.enabled ? 'has no tool' : 'is switched off and has no tool'}`, { key, enabled: true, tool });
  return say(`the tier "${key}" is missing from this server`, { key, label, search, fade, enabled: true, agents_only, tool });
}
