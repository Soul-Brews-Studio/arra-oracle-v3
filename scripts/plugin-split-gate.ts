#!/usr/bin/env bun
/**
 * The plugin-split gate (#3135, docs/plugin-split/RECIPE.md). Given a plugin folder and the old URLs and MCP tool names
 * it must keep serving, it checks what a wave 1 / wave 2 move must prove before core drops the feature:
 *   loader        the loader and the catalog reader accept plugin.json (the checks installPlugin runs)
 *   handlers      every handler plugin.json names is exported by name
 *   shims         every old URL (method + path) and old tool name is declared by the plugin
 *   size          every file within 250 lines (--max-lines)
 *   core-imports  no file imports arra's source
 *   tests         tests/ has tests (warn: the hygiene, manifest, contract trio and tests/golden/)
 *   index         with --index: the arra-plugins entry has the shape check.ts accepts and says what the manifest provides
 *
 *   bun scripts/plugin-split-gate.ts <plugin-dir> [--url "GET /api/threads"]... [--tool oracle_thread]...
 *       [--old old.json] [--index path/to/index.json|entry.json] [--max-lines 250] [--json]
 *
 * --old reads { "urls": [...], "tools": [...] }. Exit 1 when any check fails; warnings are printed and do not fail.
 * It does not run the plugin's tests (run `just test` for that) and does not prove parity: that is tests/golden/.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { check, coreImportCheck, handlerCheck, loaderCheck, shimCheck, sizeCheck, testsCheck, type Check } from './plugin-split-gate-checks.ts';
import { indexProblems } from './plugin-split-gate-index.ts';

export interface GateOptions { dir: string; urls?: string[]; tools?: string[]; index?: string; maxLines?: number }
export interface GateResult { ok: boolean; dir: string; checks: Check[] }

export async function runGate(options: GateOptions): Promise<GateResult> {
  const dir = resolve(options.dir);
  const urls = options.urls ?? [], tools = options.tools ?? [];
  const checks: Check[] = [];
  if (!existsSync(dir)) return { ok: false, dir, checks: [check('loader', [`${dir} does not exist`], '')] };
  const loaded = loaderCheck(dir);
  checks.push(loaded.check);
  if (loaded.manifest) {
    checks.push(await handlerCheck(dir, loaded.manifest), shimCheck(loaded.manifest, urls, tools));
  }
  checks.push(sizeCheck(dir, options.maxLines ?? 250), coreImportCheck(dir), ...testsCheck(dir, urls.length + tools.length > 0));
  if (options.index && loaded.raw) {
    let problems: string[];
    try { problems = indexProblems(JSON.parse(readFileSync(resolve(options.index), 'utf8')), loaded.raw); } catch (e) { problems = [`cannot read ${options.index}: ${(e as Error).message}`]; }
    checks.push(check('index', problems, 'the index entry has the shape check.ts accepts and matches the manifest'));
  } else checks.push({ name: 'index', level: 'warn', detail: 'no --index given: the arra-plugins entry was not checked' });
  return { ok: checks.every((c) => c.level !== 'fail'), dir, checks };
}

export function parseArgs(argv: string[]): GateOptions & { json: boolean } {
  const o: GateOptions & { json: boolean } = { dir: '', urls: [], tools: [], json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i] ?? '';
    if (a === '--url' || a === '-u') o.urls!.push(next());
    else if (a === '--tool' || a === '-t') o.tools!.push(next());
    else if (a === '--old') { const old = JSON.parse(readFileSync(resolve(next()), 'utf8')); o.urls!.push(...(old.urls ?? [])); o.tools!.push(...(old.tools ?? [])); }
    else if (a === '--index') o.index = next();
    else if (a === '--max-lines') o.maxLines = Number(next());
    else if (a === '--json') o.json = true;
    else if (!a.startsWith('-') && !o.dir) o.dir = a;
    else throw new Error(`unknown argument ${a}`);
  }
  if (!o.dir) throw new Error('usage: bun scripts/plugin-split-gate.ts <plugin-dir> [--url "GET /path"] [--tool name] [--old file] [--index file] [--max-lines N] [--json]');
  return o;
}

if (import.meta.main) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const result = await runGate(opts);
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else {
      for (const c of result.checks) console.log(`${c.level === 'ok' ? 'ok  ' : c.level === 'warn' ? 'warn' : 'FAIL'} ${c.name.padEnd(14)} ${c.detail}`);
      console.log(result.ok ? `gate: ok (${result.checks.filter((c) => c.level === 'warn').length} warnings)` : `gate: FAILED (${result.checks.filter((c) => c.level === 'fail').length})`);
    }
    process.exit(result.ok ? 0 : 1);
  } catch (e) { console.error((e as Error).message); process.exit(2); }
}
