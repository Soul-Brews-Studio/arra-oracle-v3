// #3328: a no-tenant reindex smart-deleted indexer rows of ANY tenant whose source file is not under its repo root.
import { expect, test } from 'bun:test';
import { repoRoot, row, runOracleReindex, seedAcme, writeNote } from './_kit.ts';

test('no-tenant reindex does not delete another tenant\'s indexer row', async () => {
  for (const n of ['a', 'b', 'c']) writeNote(`ψ/memory/resonance/${n}.md`, `# ${n}\n\nresonance note ${n}`);
  await runOracleReindex({ repoRoot, backup: false }); // default rows for a, b, c: the stale acme row stays under the 50% guard
  seedAcme('acme:resonance_gone', 'ψ/memory/resonance/gone.md', null);
  await runOracleReindex({ repoRoot, backup: false });
  expect(row('acme:resonance_gone')).not.toBeNull();
});
