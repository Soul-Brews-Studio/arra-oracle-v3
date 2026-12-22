/** Which copy of the repo's own packages a run tests (#3481). In a worktree whose node_modules is a link to another checkout,
 *  `@ui-oracle/shared-ui` is that checkout's: green says nothing about this one. */
import { existsSync, globSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;
type Manifest = { name?: string; workspaces?: string[] } & Partial<Record<typeof LISTS[number], Record<string, string>>>;
export interface OwnPackage { name: string; user: string; own: string; loaded: string | null; ok: boolean }

/** Where an import of `name` from `folder` ends: the nearest node_modules that has it, links followed. */
function loadedFrom(folder: string, name: string): string | null {
  for (let at = folder; ; at = dirname(at)) {
    const found = join(at, 'node_modules', name);
    if (existsSync(found)) return realpathSync(found);
    if (at === dirname(at)) return null;
  }
}

/** Every package of a workspace that the root or another workspace names in its package.json, and the folder that part really gets. */
export function ownPackages(root: string): OwnPackage[] {
  const read = (folder: string): Manifest | null => {
    const file = join(folder, 'package.json');
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Manifest : null;
  };
  const spaces = (read(root)?.workspaces ?? []).flatMap((pattern) => globSync(pattern, { cwd: root })).sort();
  const own = new Map(spaces.flatMap((path) => { const name = read(join(root, path))?.name; return name ? [[name, path] as const] : []; }));
  return ['.', ...spaces].flatMap((user) => {
    const manifest = read(join(root, user));
    const named = new Set(LISTS.flatMap((list) => Object.keys(manifest?.[list] ?? {})));
    return [...named].filter((name) => own.has(name)).map((name) => {
      const path = own.get(name)!, loaded = loadedFrom(join(root, user), name);
      return { name, user, own: path, loaded, ok: loaded === realpathSync(join(root, path)) };
    });
  });
}

/** For the result: the folder and the commit that last changed it. */
export function saysWhich({ name, own, loaded, ok }: OwnPackage, root: string): string {
  if (!loaded) return `NOT tested with ${name}: it is not installed`;
  const run = Bun.spawnSync(['git', 'log', '-1', '--format=%h', '--', '.'], { cwd: loaded, env: process.env });
  const commit = run.stdout.toString().trim() || 'no commit';
  return `tested with ${name} from ${ok ? relative(realpathSync(root), loaded) : loaded} (last changed in ${commit})${ok ? '' : `, NOT with ${own} of this checkout`}`;
}
