/** The type checks of a full gate: those of `bun run build` (root and cli) and those of the frontend build (#3481). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface TypeCheck { name: string; cwd: string; args: string[] }

/** `left`: a check that cannot run here, said on the result line. */
export function typeChecks(root: string): { run: TypeCheck[]; left: string[] } {
  const run: TypeCheck[] = [{ name: 'tsc', cwd: '.', args: ['--noEmit'] }], left: string[] = [];
  if (existsSync(join(root, 'cli/tsconfig.json'))) run.push({ name: 'tsc cli', cwd: '.', args: ['--noEmit', '-p', 'cli'] });
  const config = join(root, 'frontend/tsconfig.json');
  if (!existsSync(config)) return { run, left };
  if (!existsSync(join(root, 'frontend/node_modules'))) return { run, left: ['tsc frontend (no frontend/node_modules)'] };
  // `tsc -b` of the frontend build, one project at a time: -b would leave build info in node_modules and skip by it next time
  const projects = [...readFileSync(config, 'utf8').matchAll(/"path"\s*:\s*"([^"]+)"/g)].map(([, path]) => path!);
  for (const project of projects.length ? projects : ['tsconfig.json']) run.push({ name: `tsc frontend ${project.replace('./', '')}`, cwd: 'frontend', args: ['--noEmit', '-p', project] });
  return { run, left };
}
