/**
 * The arra-plugins index rules, for the entry of one plugin (docs/plugin-split/RECIPE.md "the index entry").
 * The same rules as arra-plugins/check.ts, so the gate fails here before the PR to that repo does:
 * name /^[a-z0-9][a-z0-9-]{0,63}$/, repo owner/repo, provides non-empty from the known values, description 1-500
 * characters, minArra text, no other keys, entries sorted by name. Plus the two things only this gate can see: the entry
 * names the plugin the manifest names, and its `provides` is what the manifest really provides.
 */
import { providesOf } from '@/plugins/provides.ts';

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const INDEX_PROVIDES = ['page', 'menu', 'mcp', 'api', 'cli', 'server', 'embedder'];
const KEYS = ['name', 'repo', 'provides', 'description', 'minArra'];

type Entry = Record<string, unknown>;

/** Problems with one index entry; an empty list means check.ts would accept it. */
export function entryProblems(entry: unknown, where = 'entry'): string[] {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [`${where}: must be an object`];
  const e = entry as Entry;
  const out: string[] = [];
  if (typeof e.name !== 'string' || !NAME.test(e.name)) out.push(`${where}: name must match ${NAME}`);
  if (typeof e.repo !== 'string' || !REPO.test(e.repo)) out.push(`${where}: repo must be owner/repo`);
  if (!Array.isArray(e.provides) || e.provides.length === 0) out.push(`${where}: provides must be a non-empty list`);
  else for (const value of e.provides) if (!INDEX_PROVIDES.includes(String(value))) out.push(`${where}: unknown provides "${value}"`);
  if (typeof e.description !== 'string' || !e.description.trim() || e.description.length > 500) out.push(`${where}: description must be 1-500 characters`);
  if (e.minArra !== undefined && typeof e.minArra !== 'string') out.push(`${where}: minArra must be text`);
  const extra = Object.keys(e).filter((key) => !KEYS.includes(key));
  if (extra.length) out.push(`${where}: unknown field ${extra.join(', ')}`);
  return out;
}

/** The entry the file holds for `name`: a whole index.json ({ version, plugins }), a bare entry, or a list of entries. */
export function findEntry(file: unknown, name: string): { entry: unknown; list: Entry[] | null } {
  if (Array.isArray(file)) return { entry: file.find((e) => e?.name === name), list: file as Entry[] };
  const f = file as Entry;
  if (f && Array.isArray(f.plugins)) return { entry: (f.plugins as Entry[]).find((e) => e?.name === name), list: f.plugins as Entry[] };
  return { entry: file, list: null };
}

/** Everything the gate says about the index entry: shape, sorted list, same name, same provides. */
export function indexProblems(file: unknown, manifest: Record<string, unknown>): string[] {
  const name = String(manifest.name);
  const { entry, list } = findEntry(file, name);
  if (entry === undefined) return [`no index entry named ${name}`];
  const out = entryProblems(entry, `entry ${name}`);
  if (list) {
    const names = list.map((e) => String(e?.name));
    if (names.join('\n') !== [...names].sort().join('\n')) out.push('plugins must be sorted by name');
    if (names.filter((n) => n === name).length > 1) out.push(`${name} is listed twice`);
  }
  const e = entry as Entry;
  if (e && typeof e === 'object' && e.name !== name) out.push(`entry name ${JSON.stringify(e.name)} is not the manifest name ${JSON.stringify(name)}`);
  if (e && Array.isArray(e.provides)) {
    const want = providesOf(manifest as Parameters<typeof providesOf>[0]).sort().join(',');
    const have = [...(e.provides as unknown[])].map(String).sort().join(',');
    if (want !== have) out.push(`entry provides [${have}] but the manifest provides [${want}]`);
  }
  return out;
}
