/** What Studio keeps in the browser: names without a server stand in one module, and no access to the storage can stop a page. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..', 'frontend');
const PLAIN = /(['"`])(?:arra-space|arra-tenant|arra-tenant-token|oracle-studio-host|oracle-studio-host-recent)\1/;
const sources: Array<[string, string[]]> = [];
for (const dir of ['src', 'shared-ui/src']) {
  for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan(join(ROOT, dir))) {
    if (!file.includes('__tests__')) sources.push([`${dir}/${file}`, (await Bun.file(join(ROOT, dir, file)).text()).split('\n')]);
  }
}
const isComment = (line: string) => /^\s*(\/\/|\*|\/\*)/.test(line);
/** Lines that touch localStorage outside a `try` that opened at most eight lines above. */
function unguarded(lines: string[]): number[] {
  return lines.flatMap((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '').replace(/typeof localStorage/g, '');
    if (isComment(line) || !/\blocalStorage\b(?!['`])/.test(code) || /\btry\s*\{/.test(line)) return [];
    const above = lines.slice(Math.max(0, i - 8), i);
    const opened = above.findLastIndex((l) => /\btry\s*\{\s*$/.test(l));
    return opened >= 0 && !above.slice(opened + 1).some((l) => /^\s*\}\s*catch/.test(l)) ? [] : [i + 1];
  });
}

test('a name without its server is spelled in the module that puts the storage in order, nowhere else', () => {
  expect(sources.length).toBeGreaterThan(200);
  expect(sources.filter(([, lines]) => lines.some((l) => !isComment(l) && PLAIN.test(l))).map(([file]) => file)).toEqual(['shared-ui/src/server-keys.ts']);
});

test('every access to localStorage is guarded', () => {
  expect(unguarded(['const a = localStorage.getItem(k);'])).toEqual([1]);
  expect(unguarded(['try {', '  x();', '} catch { y(); }', 'localStorage.setItem(k, v);'])).toEqual([4]);
  expect(unguarded(['try {', '  localStorage.setItem(k, v);', '} catch {}'])).toEqual([]);
  expect(sources.flatMap(([file, lines]) => unguarded(lines).map((n) => `${file}:${n}`))).toEqual([]);
});
