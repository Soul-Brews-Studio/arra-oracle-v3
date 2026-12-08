import { describe, expect, test } from 'bun:test';
import { runGate } from '../../../scripts/plugin-split-gate.ts';
import { find, lines, plugin } from './fixture.ts';

const run = async (opts: Parameters<typeof plugin>[0], extra: { maxLines?: number; urls?: string[] } = {}) => (await runGate({ dir: plugin(opts), ...extra })).checks;

describe('size', () => {
  test('250 lines pass, 251 fail, and the file is named', async () => {
    expect(find(await run({ files: { 'a.ts': lines(250) } }), 'size').level).toBe('ok');
    expect(find(await run({ files: { 'a.ts': lines(251) } }), 'size')).toMatchObject({ level: 'fail', detail: 'over 250 lines: a.ts (251)' });
  });

  test('markdown, json and the justfile count too; golden files, node_modules and lock files do not', async () => {
    expect(find(await run({ files: { 'README.md': lines(300) } }), 'size').level).toBe('fail');
    expect(find(await run({ files: { justfile: lines(300) } }), 'size').level).toBe('fail');
    const skipped = { 'tests/golden/big.json': lines(900), 'node_modules/x/i.ts': lines(900), 'bun.lock': lines(900), 'web/dist/app.min.js': lines(900) };
    expect(find(await run({ files: skipped }), 'size').level).toBe('ok');
  });

  test('--max-lines changes the limit', async () => {
    expect(find(await run({ files: { 'a.ts': lines(40) } }, { maxLines: 30 }), 'size').level).toBe('fail');
  });
});

describe('core imports', () => {
  test('an import of @/ or @tools/ in plugin code fails; in tests/ it is allowed', async () => {
    expect(find(await run({ files: { 'x.ts': "import { a } from '@/db/index.ts';\n" } }), 'core-imports')).toMatchObject({ level: 'fail', detail: "x.ts imports arra's source" });
    expect(find(await run({ files: { 'y.mjs': "import t from '@tools/x.ts';\n" } }), 'core-imports').level).toBe('fail');
    expect(find(await run({ files: { 'tests/z.test.ts': "import { a } from '@/db/index.ts';\n" } }), 'core-imports').level).toBe('ok');
  });

  test('a commented-out import does not count', async () => {
    expect(find(await run({ files: { 'x.ts': "// import { a } from '@/db/index.ts';\n" } }), 'core-imports').level).toBe('ok');
  });
});

describe('tests', () => {
  test('no test file fails; a missing template test or an empty golden folder is a warning', async () => {
    expect(find(await run({ noTests: true }), 'tests').level).toBe('fail');
    const partial = await run({ noTests: true, files: { 'tests/a.test.ts': "import {test} from 'bun:test'; test('x',()=>{});\n" } }, { urls: ['/api/sample'] });
    expect(find(partial, 'tests').level).toBe('ok');
    expect(find(partial, 'tests-template')).toMatchObject({ level: 'warn' });
    expect(find(partial, 'golden').level).toBe('warn');
  });

  test('a recorded golden file clears the golden warning', async () => {
    const checks = await run({ files: { 'tests/golden/get-api-sample.json': '{}' } }, { urls: ['/api/sample'] });
    expect(find(checks, 'golden').level).toBe('ok');
  });
});
