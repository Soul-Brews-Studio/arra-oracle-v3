/** Which tools implement which interface: declared in the manifest, or guessed from the input schema. */
import type { ArraInterface, ImplementsHow, JsonSchema } from './interface.ts';
import { INTERFACES } from './interfaces.ts';

/** What discovery needs from a tool: what `tools/list` returns, plus our optional manifest field. */
export interface DiscoverableTool { name: string; description?: string; inputSchema?: JsonSchema; implements?: string[] }
export interface Implementation { tool: string; peer: string; how: ImplementsHow }
export interface Discovery { interfaces: Array<{ id: string; summary: string; implementations: Implementation[] }>; unmatched: string[] }

/** The field name this tool uses for an interface field, or null if it has none. */
export function fieldFor(iface: ArraInterface, field: string, schema: JsonSchema | undefined): string | null {
  const props = schema?.properties ?? {};
  for (const name of [field, ...(iface.aliases?.[field] ?? [])]) if (name in props) return name;
  return null;
}

/**
 * Guessing needs at least one required input field to anchor on: `{}` fits every tool, so an interface without
 * required inputs (arra.tiers/1) is only ever declared, never guessed.
 */
export function guessImplements(iface: ArraInterface, schema: JsonSchema | undefined): boolean {
  const required = iface.input.required ?? [];
  return required.length > 0 && required.every((f) => fieldFor(iface, f, schema) !== null);
}

/** Map an interface input onto one tool's argument names (aliases), or the interface's own toArgs. */
export function argsFor(iface: ArraInterface, input: Record<string, unknown>, schema: JsonSchema | undefined): Record<string, unknown> {
  if (iface.toArgs) return iface.toArgs(input as never, schema ?? {});
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)
    .map(([k, v]) => [fieldFor(iface, k, schema) ?? k, v]));
}

/** Group tools by interface. `peer` = 'local' for this arra, else the paired oracle's short name. */
export function discover(toolsByPeer: Record<string, DiscoverableTool[]>, interfaces = INTERFACES): Discovery {
  const matched = new Set<string>();
  const result = interfaces.map((iface) => {
    const implementations: Implementation[] = [];
    for (const [peer, tools] of Object.entries(toolsByPeer)) {
      for (const tool of tools) {
        const how: ImplementsHow | null = tool.implements?.includes(iface.id) ? 'declared'
          : guessImplements(iface, tool.inputSchema) ? 'guessed' : null;
        if (!how) continue;
        implementations.push({ tool: tool.name, peer, how });
        matched.add(`${peer}:${tool.name}`);
      }
    }
    return { id: iface.id, summary: iface.summary, implementations };
  });
  const unmatched = Object.entries(toolsByPeer).flatMap(([peer, tools]) =>
    tools.filter((t) => !matched.has(`${peer}:${t.name}`)).map((t) => `${peer}:${t.name}`));
  return { interfaces: result, unmatched };
}
