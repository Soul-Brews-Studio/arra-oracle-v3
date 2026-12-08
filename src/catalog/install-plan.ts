/**
 * Working out what an install needs (#3162), before anything is moved into the install dir. The repo is cloned into a
 * `.installing-*` folder, its plugin.json read, and each name in its `depends` is looked up: a built-in or installed
 * plugin is checked against the range written for it; one that is not there is found in the plugin indexes
 * (src/catalog/available.ts), cloned the same way and walked in turn. The result is a list, dependencies first, of
 * folders ready to move. Any problem (a dependency in no index, a version outside the range, a cycle, a clone that
 * fails) sets every folder cloned so far aside and refuses; nothing is half installed.
 */
import { satisfies, needText, type DependRanges } from '../plugins/dependency-spec.ts';
import { CORE_VERSION } from '../plugins/core-version.ts';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { readCatalog } from './catalog.ts';
import { githubSource } from './github-source.ts';
import { indexEntry } from './index-lookup.ts';
import { installedPlugins, readInstalled } from './installed.ts';
import { NAME, cloneRepo, putAside, type Fail } from './install-fs.ts';

export interface PlanStep { name: string; version?: string; tmp: string; repo: string; depends: string[] }
export type Plan = { ok: true; steps: PlanStep[]; off: string[] } | Fail;

interface Want { name: string; range?: string; by: string }

/** Clone `url`, check what came out, and walk its dependencies. */
export async function planInstall(url: string, ref: string | undefined, repo: string): Promise<Plan> {
  const steps: PlanStep[] = [];
  const held: string[] = []; // every clone made, until the caller moves them
  const off = new Set<string>();
  const have = new Map(readCatalog().map((plugin) => [plugin.name, plugin]));

  const fail = (status: Fail['status'], error: string): Fail => { for (const tmp of held) { try { putAside(tmp, 'refused'); } catch { /* already moved */ } } return { ok: false, status, error }; };

  /** The reason `plugin` (at `version`) is not good enough for `want`, or undefined. */
  const mismatch = (want: Want | undefined, found: string, version: string | undefined): string | undefined => {
    if (!want) return undefined;
    if (found !== want.name) return `${want.by} needs "${want.name}", but its repo's plugin.json is named "${found}"`;
    if (want.range && version && !satisfies(version, want.range)) return `${want.by} needs ${want.name} ${want.range}, but the index offers ${version}`;
    return undefined;
  };

  /** `chain`: the names being planned above this plugin (a dependency that names one of them closes a loop). */
  async function visit(cloneUrl: string, cloneRef: string | undefined, source: string, want: Want | undefined, chain: string[]): Promise<Fail | null> {
    const cloned = await cloneRepo(cloneUrl, cloneRef);
    if (!cloned.ok) return fail(cloned.status, cloned.error);
    held.push(cloned.tmp);
    const plugin = readInstalled(cloned.tmp);
    const label = want ? `dependency ${want.name} (${source}): ` : '';
    if (!plugin) return fail(400, `${label}the repo has no plugin.json the loader accepts`);
    const { name, depends, dependRanges } = { name: plugin.def.name, depends: plugin.def.depends ?? [], dependRanges: plugin.def.dependRanges as DependRanges | undefined };
    if (!NAME.test(name)) return fail(400, `${label}plugin name ${JSON.stringify(name)} must be lowercase letters, digits or -`);
    const wrong = mismatch(want, name, plugin.version);
    if (wrong) return fail(409, wrong);
    if (BUILTIN_PLUGINS.some((p) => p.name === name)) return fail(409, `${name} is a built-in plugin`);
    if (!want && (installedPlugins().some((p) => p.def.name === name))) return fail(409, `${name} is already installed (update it with maw plugin update ${name})`);
    const here = [...chain, name];
    for (const dependency of depends) {
      const range = dependRanges?.[dependency];
      const need = `${name} needs ${needText(dependency, dependRanges)}`;
      if (here.includes(dependency)) return fail(409, `dependency cycle: ${[...here, dependency].join(' -> ')}`);
      const planned = steps.find((step) => step.name === dependency);
      const present = have.get(dependency);
      const version = planned ? planned.version : present ? present.version ?? CORE_VERSION : undefined;
      if (planned || present) {
        if (range && version && !satisfies(version, range)) {
          return fail(409, `${need}, but ${dependency} ${version} is ${planned ? 'about to be installed' : present!.source === 'builtin' ? 'built in' : 'installed'}${present && present.source !== 'builtin' ? ` (update it with maw plugin update ${dependency})` : ''}`);
        }
        if (present && !present.enabled) off.add(dependency);
        continue;
      }
      const listed = await indexEntry(dependency);
      const listedUrl = listed ? githubSource(listed.repo) : null;
      if (!listed || !listedUrl) return fail(404, `${need}, which is not installed and no plugin index lists it`);
      const failure = await visit(listedUrl, undefined, listed.repo, { name: dependency, range, by: name }, here);
      if (failure) return failure;
    }
    steps.push({ name, ...(plugin.version ? { version: plugin.version } : {}), tmp: cloned.tmp, repo: source, depends });
    return null;
  }

  const failure = await visit(url, ref, repo, undefined, []);
  return failure ?? { ok: true, steps, off: [...off] };
}
