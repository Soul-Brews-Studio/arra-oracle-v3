/**
 * The translation build check (#3161): every `t('area.key')` in the Studio's sources has an `en` entry, and `th` is
 * reported against it. `bun scripts/i18n-keys.ts` prints the report; tests/build/i18n-keys.test.ts fails on what must not
 * happen (a key used and missing from `en`, a non-literal key, a placeholder `th` dropped) and only prints the rest
 * (keys `th` has not translated yet).
 *
 * A key is a literal: `t('plugins.title')`, or two in a ternary: `t(on ? 'a.on' : 'a.off')`. A key built at run time
 * (a template string, a variable) cannot be checked, so it is refused; the two places that build keys from data
 * (menu labels and space names, `labelOf`) are covered by their own check in the test. A plural key `x` is there when `x_other` is.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dir, '..');
export const LOCALES_DIR = 'frontend/src/locales';
export const SOURCE_DIRS = ['frontend/src', 'frontend/shared-ui/src'];
export const KEY = /^[a-z][a-z0-9]*(\.[A-Za-z0-9_-]+)+$/;
const PLURAL = /_(zero|one|two|few|many|other)$/;

export interface Use { key: string; file: string; line: number }
export interface Problem { file: string; line: number; why: string }

/** The text of the first argument of the call whose `(` is at `open`, up to the `,` or `)` that ends it. */
function firstArgument(text: string, open: number): string {
  let depth = 0;
  let quote = '';
  for (let at = open + 1; at < text.length; at++) {
    const c = text[at];
    if (quote) { if (c === '\\') at++; else if (c === quote) quote = ''; continue; }
    if (c === '\'' || c === '"' || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (depth === 0) return text.slice(open + 1, at); depth--; }
    else if (c === ',' && depth === 0) return text.slice(open + 1, at);
  }
  return text.slice(open + 1);
}

/** The text with comments blanked (same length, same lines), so a `t('x')` in a doc comment is not a use. Strings are kept whole. */
export function blankComments(text: string): string {
  let out = '';
  let quote = '';
  for (let at = 0; at < text.length; at++) {
    const c = text[at];
    const two = text.slice(at, at + 2);
    if (quote) { out += c; if (c === '\\') out += text[++at] ?? ''; else if (c === quote) quote = ''; continue; }
    if (two === '//') { const end = text.indexOf('\n', at); const stop = end < 0 ? text.length : end; out += ' '.repeat(stop - at); at = stop - 1; continue; }
    if (two === '/*') { const end = text.indexOf('*/', at + 2); const stop = end < 0 ? text.length : end + 2; out += text.slice(at, stop).replace(/[^\n]/g, ' '); at = stop - 1; continue; }
    if (c === '\'' || c === '"' || c === '`') quote = c;
    out += c;
  }
  return out;
}

/** Every `t(...)` call in one file's text: the keys it names, and what is wrong with the ones it cannot name. */
export function scan(file: string, source: string): { uses: Use[]; problems: Problem[] } {
  const text = blankComments(source);
  const uses: Use[] = [];
  const problems: Problem[] = [];
  for (const match of text.matchAll(/(?<![\w.$])t\(/g)) {
    const line = text.slice(0, match.index).split('\n').length;
    const arg = firstArgument(text, match.index + 1).trim();
    if (!arg) continue;
    const literals = [...arg.matchAll(/(['"])((?:(?!\1)[^\\\n]|\\.)*)\1/g)].map((m) => m[2]);
    if (!literals.length || arg.includes('`')) { problems.push({ file, line, why: `t(${arg.slice(0, 40)}) is not a literal key` }); continue; }
    for (const key of literals) {
      if (KEY.test(key)) uses.push({ key, file, line });
      else problems.push({ file, line, why: `"${key}" is not a key (area.name, lower case)` });
    }
  }
  return { uses, problems };
}

export const sourceFiles = (): string[] => {
  const out = Bun.spawnSync(['git', 'ls-files', '--cached', '--others', '--exclude-standard', ...SOURCE_DIRS], { cwd: ROOT }).stdout.toString();
  return out.split('\n').filter((f) => /\.tsx?$/.test(f) && !/(__tests__|\.test\.|\.d\.ts$|shared-ui\/src\/i18n\/)/.test(f));
};

export type Catalog = Record<string, string>;
export const readLocale = (locale: string): Catalog => JSON.parse(readFileSync(resolve(ROOT, LOCALES_DIR, `${locale}.json`), 'utf8'));

/** `x` is in the catalog when `x` or its plural form `x_other` is. */
export const has = (catalog: Catalog, key: string) => key in catalog || `${key}_other` in catalog;
export const baseKey = (key: string) => key.replace(PLURAL, '');
export const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)(?::\w+)?\}/g)].map((m) => m[1]))].sort();

export function report() {
  const en = readLocale('en');
  const th = readLocale('th');
  const uses: Use[] = [];
  const problems: Problem[] = [];
  for (const file of sourceFiles()) {
    const found = scan(file, readFileSync(resolve(ROOT, file), 'utf8'));
    uses.push(...found.uses);
    problems.push(...found.problems);
  }
  const keys = [...new Set(uses.map((use) => use.key))].sort();
  return {
    en, th, keys, uses, problems,
    missingInEn: keys.filter((key) => !has(en, key)),
    missingInTh: Object.keys(en).filter((key) => !(key in th) && !(PLURAL.test(key) && !(key.endsWith('_other')) && `${baseKey(key)}_other` in th)),
    orphansInTh: Object.keys(th).filter((key) => !(key in en) && !has(en, baseKey(key))),
    unusedInEn: Object.keys(en).filter((key) => !/^(menu|space\.name)\./.test(key) && !keys.includes(baseKey(key))),
  };
}

if (import.meta.main) {
  const r = report();
  console.log(`${r.keys.length} keys used in ${new Set(r.uses.map((u) => u.file)).size} files; en ${Object.keys(r.en).length} keys, th ${Object.keys(r.th).length}`);
  for (const [name, list] of [['used but missing from en', r.missingInEn], ['not translated to th yet', r.missingInTh], ['in th but not in en', r.orphansInTh], ['in en but never used', r.unusedInEn]] as const) {
    console.log(`${name}: ${list.length}${list.length ? `\n  ${list.join('\n  ')}` : ''}`);
  }
  for (const p of r.problems) console.log(`${p.file}:${p.line} ${p.why}`);
  process.exitCode = r.missingInEn.length || r.problems.length ? 1 : 0;
}
