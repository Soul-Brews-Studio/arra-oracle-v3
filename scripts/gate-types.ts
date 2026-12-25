/** The type checks of a full gate: those of `bun run build` (root and cli), those of the frontend build and the other
 *  projects of the repo (#3481). */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

export interface TypeCheck { name: string; cwd: string; args: string[] }

/** Projects with a tsconfig of their own that no build of the root runs. Their packages are those of the root. */
const OTHERS = ['workers/mcp', 'tools/maw-plugin-arra', 'packages/canvas-plugins', 'frontend/shared-ui'];
const TSCONFIG = /(^|\/)tsconfig[^/]*\.json$/;

/** `left`: what is not type checked, said on the result line: every tsconfig of `files` that no check uses, and a check that
 *  cannot run here. `missing`: why such a check cannot run; a run with it is not complete. */
export function typeChecks(root: string, files: string[] = []): { run: TypeCheck[]; left: string[]; missing?: string } {
  const run: TypeCheck[] = [{ name: 'tsc', cwd: '.', args: ['--noEmit'] }], used = new Set(['tsconfig.json']);
  const left = () => files.filter((file) => TSCONFIG.test(file) && !used.has(file) && existsSync(join(root, file))).sort();
  if (existsSync(join(root, 'cli/tsconfig.json'))) { run.push({ name: 'tsc cli', cwd: '.', args: ['--noEmit', '-p', 'cli'] }); used.add('cli/tsconfig.json'); }
  for (const project of OTHERS) {
    if (!existsSync(join(root, project, 'tsconfig.json'))) continue;
    run.push({ name: `tsc ${project}`, cwd: '.', args: ['--noEmit', '-p', project] });
    used.add(`${project}/tsconfig.json`);
  }
  const config = join(root, 'frontend/tsconfig.json');
  if (!existsSync(config)) return { run, left: left() };
  // `tsc -b` of the frontend build, one project at a time: -b would leave build info in node_modules and skip by it next time
  const referenced = [...readFileSync(config, 'utf8').matchAll(/"path"\s*:\s*"([^"]+)"/g)].map(([, path]) => path!);
  const projects = referenced.length ? referenced : ['tsconfig.json'];
  used.add('frontend/tsconfig.json');
  for (const project of projects) used.add(posix.join('frontend', project.endsWith('.json') ? project : `${project}/tsconfig.json`));
  if (!existsSync(join(root, 'frontend/node_modules'))) {
    const missing = 'the frontend packages are missing (no frontend/node_modules), so the Studio is not type checked: bun install --cwd frontend';
    return { run, left: ['tsc frontend', ...left()], missing };
  }
  for (const project of projects) run.push({ name: `tsc frontend ${project.replace('./', '')}`, cwd: 'frontend', args: ['--noEmit', '-p', project] });
  return { run, left: left() };
}
