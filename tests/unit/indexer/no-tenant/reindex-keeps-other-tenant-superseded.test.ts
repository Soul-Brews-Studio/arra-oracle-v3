// #3328: a no-tenant reindex read "every tenant's" indexer rows of a source file as stale copies to supersede, so an
// acme row of the same path was claimed by the default run (stopped only by the 0032 cross-tenant trigger, which then
// aborted the whole reindex).
import { expect, test } from 'bun:test';
import { repoRoot, row, runOracleReindex, seedAcme, writeNote } from './_kit.ts';

test('no-tenant reindex leaves another tenant\'s row of the same source file alone', async () => {
  writeNote('ψ/memory/resonance/x.md', '# x\n\nresonance note x');
  seedAcme('acme:resonance_x', 'ψ/memory/resonance/x.md', null);
  await runOracleReindex({ repoRoot, backup: false });
  expect(row('acme:resonance_x')?.superseded_by).toBeNull();
});
