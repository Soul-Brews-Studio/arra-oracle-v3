/**
 * The checks of scripts/plugin-split-gate.ts, one function each. Each returns a Check: { name, level, detail }, with
 * level 'ok', 'warn' (printed, does not fail the gate) or 'fail'.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readInstalled } from '@/catalog/installed.ts';
import { normalizeUnifiedPluginManifest, type NormalizedUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { resolveContainedPluginEntry } from '@/plugins/path-containment.ts';

export interface Check { name: string; level: 'ok' | 'warn' | 'fail'; detail: string }
export const check = (name: string, problems: string[], okDetail: string, level: 'warn' | 'fail' = 'fail'): Check =>
  problems.length ? { name, level, detail: problems.join('; ') } : { name, level: 'ok', detail: okDetail };

/** The loader's own checks: the manifest normalizes (same errors), the catalog reader accepts it, the entry stays inside the folder. */
export function loaderCheck(dir: string): { check: Check; manifest?: NormalizedUnifiedPluginManifest; raw?: Record<string, unknown> } {
  const file = join(dir, 'plugin.json');
  if (!existsSync(file)) return { check: check('loader', ['no plugin.json'], '') };
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { check: check('loader', [`plugin.json is not JSON: ${(e as Error).message}`], '') }; }
  try {
    const manifest = normalizeUnifiedPluginManifest(raw);
    const entry = resolveContainedPluginEntry(dir, manifest.entry);
    const problems = [...(existsSync(entry) ? [] : [`entry ${manifest.entry} does not exist`]), ...(readInstalled(dir) ? [] : ['the catalog reader (installPlugin) refuses this plugin.json'])];
    return { check: check('loader', problems, `${manifest.name}@${manifest.version} accepted by the loader and the catalog reader`), manifest, raw };
  } catch (e) { return { check: check('loader', [(e as Error).message], '') }; }
}

/** Every handler the manifest names is a named function export; the loader would fall back to `default` and hide a typo. */
export async function handlerCheck(dir: string, manifest: NormalizedUnifiedPluginManifest): Promise<Check> {
  const wanted: Array<[string, string | undefined]> = [
    ...manifest.apiRoutes.map((r) => [`route ${r.path}`, r.handler] as [string, string | undefined]),
    ...manifest.mcpTools.map((t) => [`tool ${t.name}`, t.handler] as [string, string | undefined]),
    ...manifest.cliSubcommands.map((c) => [`cli ${c.command}`, c.handler] as [string, string | undefined]),
    ...(['init', 'destroy'] as const).flatMap((k) => (manifest.lifecycle?.[k] ? [[`lifecycle ${k}`, manifest.lifecycle[k]] as [string, string]] : [])),
  ];
  let mod: Record<string, unknown>;
  try { mod = await import(pathToFileURL(resolveContainedPluginEntry(dir, manifest.entry)).href); } catch (e) { return check('handlers', [`entry does not import: ${(e as Error).message}`], ''); }
  const problems: string[] = [];
  for (const [what, handler] of wanted) {
    if (!handler) problems.push(`${what} names no handler`);
    else if (handler === 'default') { if (typeof mod.default !== 'function') problems.push(`${what}: default is not a function`); }
    else if (typeof mod[handler] !== 'function') problems.push(`${what}: ${handler} is not an exported function${typeof mod.default === 'function' ? ' (the loader would silently call default)' : ''}`);
  }
  return check('handlers', problems, `${wanted.length} handlers, all exported by name`);
}

const segs = (path: string) => path.split('?')[0].split('/').filter(Boolean);
const same = (a: string, b: string) => a === b || a.startsWith(':') || b.startsWith(':');
export function routeCovers(manifest: NormalizedUnifiedPluginManifest, method: string, path: string): boolean {
  const want = segs(path);
  return manifest.apiRoutes.some((r) => {
    const have = segs(r.path);
    const methods = (r.methods?.length ? r.methods : ['GET']).map((m) => m.toUpperCase());
    return have.length === want.length && have.every((s, i) => same(s, want[i])) && (methods.includes('ALL') || methods.includes(method.toUpperCase()));
  });
}

/** Old URLs ("GET /api/threads", or "/api/threads" for GET) and old MCP tool names are still served by this plugin. */
export function shimCheck(manifest: NormalizedUnifiedPluginManifest, urls: string[], tools: string[]): Check {
  const problems: string[] = [];
  for (const url of urls) {
    const m = url.trim().match(/^(?:([A-Za-z]+)\s+)?(\/\S*)$/);
    if (!m) problems.push(`bad URL ${JSON.stringify(url)} (want "METHOD /path" or "/path")`);
    else if (!routeCovers(manifest, m[1] ?? 'GET', m[2])) problems.push(`${(m[1] ?? 'GET').toUpperCase()} ${m[2]} is not served by any apiRoute`);
  }
  const have = new Set(manifest.mcpTools.filter((t) => t.enabled !== false).map((t) => t.name));
  for (const tool of tools) if (!have.has(tool)) problems.push(`tool ${tool} is not declared`);
  return check('shims', problems, `${urls.length} old URLs and ${tools.length} old tools are served`);
}

const TEXT = /\.(ts|tsx|mjs|js|json|md|ya?ml)$|(^|\/)justfile$/;
const SKIP = /(^|\/)(node_modules|\.git|dist|golden)(\/|$)|\.lock$|bun\.lockb?$|\.min\./;
export function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name), rel = relative(base, full);
    if (SKIP.test(rel)) return [];
    return e.isDirectory() ? walk(full, base) : [rel];
  });
}

export function sizeCheck(dir: string, maxLines: number): Check {
  const over = walk(dir).filter((f) => TEXT.test(f)).map((f) => {
    const text = readFileSync(join(dir, f), 'utf8');
    return { f, n: text.split('\n').length - (text.endsWith('\n') ? 1 : 0) };
  }).filter((x) => x.n > maxLines).map((x) => `${x.f} (${x.n})`);
  return check('size', over.map((o) => `over ${maxLines} lines: ${o}`), `every file within ${maxLines} lines`);
}

/** A plugin never imports arra's own source. */
export function coreImportCheck(dir: string): Check {
  const hits = walk(dir).filter((f) => /\.(ts|tsx|mjs|js)$/.test(f) && !f.startsWith('tests/')).filter((f) =>
    /from\s+['"](@\/|@tools\/|@tests\/)|require\(['"]@\//.test(readFileSync(join(dir, f), 'utf8').replace(/\/\/.*$/gm, '')));
  return check('core-imports', hits.map((f) => `${f} imports arra's source`), 'no file imports arra\'s source');
}

/** tests/ holds tests; the three template tests and the golden files are expected (warn), at least one test is required (fail). */
export function testsCheck(dir: string, wantsGolden: boolean): Check[] {
  const files = existsSync(join(dir, 'tests')) ? walk(dir).filter((f) => f.startsWith('tests/') && /\.test\.(ts|mjs)$/.test(f)) : [];
  const out = [check('tests', files.length ? [] : ['tests/ holds no *.test.ts file'], `${files.length} test files`)];
  const missing = ['hygiene', 'manifest', 'contract'].filter((n) => !files.some((f) => f.endsWith(`/${n}.test.ts`)));
  out.push(check('tests-template', missing.map((n) => `tests/${n}.test.ts is missing (arra-plugin-template has it)`), 'hygiene, manifest and contract tests present', 'warn'));
  if (wantsGolden) {
    const golden = existsSync(join(dir, 'tests', 'golden')) && readdirSync(join(dir, 'tests', 'golden')).length > 0;
    out.push(check('golden', golden ? [] : ['tests/golden/ is empty: no recorded old responses to diff against'], 'tests/golden/ has recorded responses', 'warn'));
  }
  return out;
}
