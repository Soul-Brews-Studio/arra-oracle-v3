import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';

// session-*.ts use raw bun:sqlite, which the audit observer never sees: pin D8 at the source instead.
// Only these constant or placeholder-only fragments may be interpolated into SQL text; never a title, query or path.
const ALLOWED = new Set(['COLUMNS', 'clause', "ids.map(() => '?').join(',')", "opts.project !== undefined ? ' AND project = ?' : ''"]);

test('SQL templates in src/trace/session-*.ts interpolate only allowlisted fragments', () => {
  const dir = new URL('../../../../src/trace/', import.meta.url);
  const files = readdirSync(dir).filter((f) => /^session-(put|list|adopt)\.ts$/.test(f));
  expect(files.length).toBe(3);
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    const used: string[] = [];
    for (const m of src.matchAll(/`[^`]*(?:SELECT|INSERT|UPDATE|DELETE|WHERE)[^`]*`/g)) for (const e of m[0].matchAll(/\$\{([^}]*\)[^}]*|[^}]*)\}/g)) used.push(e[1].trim());
    for (const u of used) expect(ALLOWED.has(u)).toBe(true);
  }
});
