// The replaced log has no space of its own, so a private space's line names nothing: no path, no id, no reason. The same for a plugin's documents.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
const saved = process.env.ORACLE_PRIVATE_SPACES;
beforeAll(async () => { env = await openSupEnv(); process.env.ORACLE_PRIVATE_SPACES = 'cedar'; });
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; env.close(); });

test('a private space\'s line says that there was one, an open space\'s says which', async () => {
  for (const [space, word] of [['cedar', 'quilmarid'], ['kelp', 'harbour']] as const) await runWithTenant(space, async () => {
    await env.put([{ id: `${word}-1`, type: 'book', title: word, content: `the first words of ${word}` }]);
    expect((await env.put([{ id: `${word}-2`, type: 'book', title: word, content: `the second words of ${word}`, supersedes: `${word}-1`, supersedeReason: `${word} was wrong` }])).errors ?? []).toEqual([]);
  });
  const log = env.dbMod.sqlite.query('SELECT old_path, old_id, new_path, new_id, reason, project, superseded_by FROM supersede_log ORDER BY id').all() as Array<Record<string, string | null>>;
  expect(log).toHaveLength(2);
  expect(log[0]).toEqual({ old_path: '(private space)', old_id: null, new_path: null, new_id: null, reason: null, project: null, superseded_by: 'plugin:relic' });
  expect(log[1]).toMatchObject({ old_id: 'plugin_relic_harbour-1', new_id: 'plugin_relic_harbour-2', reason: 'harbour was wrong', superseded_by: 'plugin:relic' });
  expect(env.doc('plugin_relic_quilmarid-1')).toMatchObject({ superseded_by: 'plugin_relic_quilmarid-2', superseded_reason: 'quilmarid was wrong' }); // the note itself has it
});
