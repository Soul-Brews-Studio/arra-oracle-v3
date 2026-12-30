// The two other readers of the shared ψ/memory/learnings, the Huginn sweep and the vault source of a vector build, leave
// another space's note alone too.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { repoRoot, root } from '@tests/_support/note-writers-kit.ts';
import { found, learnBefore, longText, SPACES } from '@tests/_support/space-notes-kit.ts';

const { sweepHuginn } = await import('@/huginn/sweep.ts');
const { loadVaultVectorDocuments } = await import('@/routes/vector/indexer-source.ts');

for (const space of SPACES) {
  test(`the sweep stores nothing of a note of ${space}`, async () => {
    await learnBefore(space, longText(`sweep${space}`));
    await sweepHuginn({ sessionDirs: [], repoRoot, statePath: path.join(root, `sweep-${space}.json`), now: Date.now() + 1000, lookbackHours: 1 });
    expect(found(`sweep${space}`, 'default')).toEqual([]);
  });

  test(`a vector build from the vault holds no text of ${space}`, async () => {
    await learnBefore(space, longText(`vector${space}`));
    await learnBefore('default', longText(`shared${space}`));
    const text = loadVaultVectorDocuments(repoRoot, process.env.ORACLE_DB_PATH).docs.map((d) => d.document).join('\n');
    expect(text).toContain(`shared${space} lantern`);
    expect(text).not.toContain(`vector${space}`);
  });
}
