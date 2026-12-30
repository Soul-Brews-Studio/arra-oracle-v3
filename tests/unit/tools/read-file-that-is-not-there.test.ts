// "There is no such file" and "that file is another space's" are one answer. With two, anybody could ask of a name whether a private note has it.
import { beforeEach, expect, test } from 'bun:test';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, repoRoot, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn } from '@tests/_support/space-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { handleRead } from '@/tools/read.ts';

const MISSING = 'ψ/memory/learnings/2026-01-01_no-such-note.md';
/** What the tool and the route say, with the asked path taken out. */
async function answers(who: string | undefined, file: string): Promise<unknown[]> {
  const tool = toolJson(await runWithTenant(who, () => handleRead(toolContext(), { file } as never))), route = await call('GET', `/api/read?file=${file}`, undefined, who ? { 'x-oracle-tenant': who } : {});
  return [tool, route].map((said) => JSON.stringify(said).replaceAll(file, '<file>'));
}
beforeEach(() => { clear(); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });

test('a note a private space has just stored, one it stored before its folder was there, and a name nobody has: the same words to a caller without its token', async () => {
  const fresh = sourceOf(await learnIn('relic', 'the lantern of the harbour is lit at six'))!, old = sourceOf(asBefore(await learnIn('relic', 'the keeper of the harbour sleeps at noon')))!;
  refreshClosed(dbMod.sqlite, repoRoot);
  for (const who of [undefined, 'default', 'kelp']) {
    const none = await answers(who, MISSING);
    expect(JSON.stringify(none)).toContain('not found');
    expect([await answers(who, fresh), await answers(who, old)]).toEqual([none, none]);
  }
  expect(JSON.stringify(await answers(undefined, 'ψ/memory/learnings/2026-12-01_bread.md'))).toContain('a bread recipe');
});
