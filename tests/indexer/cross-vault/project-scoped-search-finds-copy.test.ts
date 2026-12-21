import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { handleSearch } from '@/server/handlers.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { applyTierSearch, planTierSearch } from '@/tiers/search.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

/**
 * What a search scoped to the COPY's project returns. The project filter is in the FTS query (server/handlers.ts), the
 * fold comes after it (routes/search/search.ts): the copy matches, then folds into the first copy. So the note is found
 * for the copy's project, shown as the first copy's row (the first vault's project and source_file), and the first
 * vault's own project-scoped search is unchanged. Pinned here so a change to the fold or the filter is a decision.
 */
test('a search scoped to the copy\'s project still finds the note, as the first copy', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  const { sqlite } = await import('@/db/index.ts');
  const plan = planTierSearch(defaultTiers());
  const asProject = async (project: string) => {
    const pool = (await handleSearch('copied second vault', 'all', 20, 0, 'fts', project)).results;
    return { pool: pool.map((r) => r.id), shown: applyTierSearch(sqlite as unknown as Database, pool, plan) as Array<{ id: string }> };
  };

  const scopedToCopy = await asProject(copy.project!);
  expect(scopedToCopy.pool).toEqual([copy.id]); // the filter keeps only the copy's own row...
  expect(scopedToCopy.shown.map((r) => r.id)).toEqual([first.id]); // ...and the fold shows the first copy

  const scopedToFirst = await asProject(first.project!);
  expect(scopedToFirst.pool).toEqual([first.id]);
  expect(scopedToFirst.shown.map((r) => r.id)).toEqual([first.id]);
}, 60_000);
