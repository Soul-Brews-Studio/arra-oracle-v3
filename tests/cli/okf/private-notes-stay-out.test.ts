// A bundle is made to be handed out: no note of another space, by its folder, its row, its trace or its words.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, row, write } from '@tests/_support/note-writers-kit.ts';
import { learnBefore, learnIn, longText } from '@tests/_support/space-notes-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const { exportOkfBundle } = await import('@/cli/okf/index.ts');
const psi = path.join(repoRoot, 'ψ');
const bundle = (sourceDir: string) => {
  const outDir = path.join(tempDir('arra-okf-private-'), 'okf');
  exportOkfBundle({ sourceDir, outDir });
  const names = (fs.readdirSync(outDir, { recursive: true }) as string[]).filter((name) => name.endsWith('.md'));
  return names.map((name) => `${name}\n${fs.readFileSync(path.join(outDir, name), 'utf-8')}`).join('\n');
};

test.each([['short', (word: string) => `the ${word} note`], ['long', longText]] as const)('%s notes', async (length, text) => {
  const old = row(await learnBefore('relic', text(`hushrow${length}`)))!.source_file;
  await learnIn('relic', text(`hushown${length}`));
  write(`ψ/tenants/cedar/inbox/handoff/2026-12-01_${length}.md`, text('hushcedar'));
  const trace = `ψ/memory/learnings/2026-12-01_trace-hush${length}.md`;
  write(trace, text('hushtrace'));
  dbMod.db.insert(dbMod.traceLog).values({ traceId: length, tenantId: 'relic', query: 'q', foundLearnings: JSON.stringify([trace]), createdAt: 1, updatedAt: 1 }).run();
  fs.copyFileSync(path.join(repoRoot, old), path.join(psi, `memory/copy-${length}.md`));
  await learnIn('default', text(`openpier${length}`));
  const link = path.join(root, `link-${length}`);
  fs.symlinkSync(psi, link);
  for (const source of [psi, path.join(psi, 'memory'), link]) {
    const out = bundle(source);
    expect(out).toContain(`openpier${length}`);
    expect(out).not.toMatch(/hush/);
    expect(out).not.toContain('tenants');
  }
});

test('without the database, or without the setting, it exports nothing', () => {
  const { ORACLE_DB_PATH: db, ORACLE_PRIVATE_SPACES: spaces } = process.env;
  try {
    process.env.ORACLE_DB_PATH = path.join(root, 'none.db');
    expect(() => bundle(psi)).toThrow('nothing was exported');
    process.env.ORACLE_DB_PATH = db;
    delete process.env.ORACLE_PRIVATE_SPACES;
    expect(() => bundle(psi)).toThrow('ORACLE_PRIVATE_SPACES');
  } finally { process.env.ORACLE_DB_PATH = db; process.env.ORACLE_PRIVATE_SPACES = spaces; }
});
