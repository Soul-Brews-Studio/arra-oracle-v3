/**
 * A tool that is exported but not listed does not exist.
 *
 * #3017 added three session read tools and #3018 the summary write tool. Both exported their definitions and handlers from
 * `src/tools/index.ts` and neither was ever added to `mcp-manifest.ts`, which is the only list `ListTools` reads and
 * `CallTool` dispatches from. So all four shipped unreachable: `oracle_session_summarize` could not be called by the very AI
 * that #3018 was written for. (Those four tools now live in the `sessions` plugin, #3142; their per-tool tests went with them.)
 *
 * Naming tools would only pin today's mistake; asserting that EVERY exported `*ToolDef` appears in the manifest catches the
 * next one, written by someone who has never read this file.
 */
import { describe, expect, test } from 'bun:test';
import { mcpTools } from '@/tools/mcp-manifest.ts';

const names = new Set(mcpTools.map((tool) => tool.name));

describe('every tool reaches MCP', () => {
  test('no tool name is registered twice', () => {
    const all = mcpTools.map((t) => t.name);
    expect(all.length).toBe(new Set(all).size);
  });

  /** Anything exported as a `*ToolDef` from the tool barrel is intended to be a tool, so it must be listed. */
  test('EVERY exported tool definition appears in the manifest', async () => {
    const barrel = await import('@/tools/index.ts') as Record<string, unknown>;

    const missing: string[] = [];
    for (const [exportName, value] of Object.entries(barrel)) {
      if (!exportName.endsWith('ToolDef')) continue;
      const defs = Array.isArray(value) ? value : [value];
      for (const def of defs) {
        const toolName = (def as { name?: string })?.name;
        if (typeof toolName !== 'string') continue;
        if (!names.has(toolName)) missing.push(`${exportName} -> ${toolName}`);
      }
    }

    expect(missing).toEqual([]);
  });
});
