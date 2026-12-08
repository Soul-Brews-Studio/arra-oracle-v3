/**
 * A throwaway repo root for the tool-switch tests. The loader reads <root>/arra.config.json first, so seeding it pins
 * every read AND write to the temp dir; ORACLE_DATA_DIR is fixed at src/config.ts import and is never the target.
 * The real config is never touched.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const ENV = ['ORACLE_REPO_ROOT', 'ORACLE_ENABLED_TOOLS', 'ORACLE_DISABLED_TOOLS', 'ORACLE_TOOL_GROUPS_HOT_RELOAD'] as const;

export function toolConfigFixture(seed: Record<string, unknown> = { disabled_tools: [] }) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tool-switch-'));
  const previous = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));
  process.env.ORACLE_REPO_ROOT = repo;
  for (const key of ENV.slice(1)) delete process.env[key];
  const file = path.join(repo, 'arra.config.json');
  const reset = (next: Record<string, unknown> = seed) => fs.writeFileSync(file, JSON.stringify(next) + '\n');
  reset();
  return {
    file,
    reset,
    raw: () => fs.readFileSync(file, 'utf-8'),
    json: () => JSON.parse(fs.readFileSync(file, 'utf-8')) as { enabled_tools: string[]; disabled_tools: string[] },
    cleanup() {
      for (const key of ENV) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
      fs.rmSync(repo, { recursive: true });
    },
  };
}

/** The tools that are on, as the MCP tool answers them. */
export const parse = (response: { content: Array<{ text: string }> }) => JSON.parse(response.content[0].text);
