// supersede_log has no space column: of a private space's note it keeps that something was replaced, not which note or why.
import { expect, test } from 'bun:test';
import { dbMod, routesOf, seed, toolContext } from '@tests/_support/note-writers-kit.ts';
import { headersOf, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { own } from '@tests/_support/move-notes-kit.ts';
import routes from '@/routes/supersede/routes.gen.ts';
import { handleSupersede } from '@/tools/supersede.ts';

const log = () => JSON.stringify(dbMod.sqlite.query('SELECT * FROM supersede_log').all());

test('over MCP and over REST: no id, path, title or reason of a private note; everybody\'s are kept as before', async () => {
  for (const id of ['mossgate-old', 'mossgate-new', 'open-old', 'open-new']) seed({ id, sourceFile: `ψ/memory/${id}.md`, createdBy: 'oracle_learn' });
  own('mossgate-old'); own('mossgate-new');
  await runWithTenant('relic', () => handleSupersede(toolContext(), { oldId: 'mossgate-old', newId: 'mossgate-new', reason: 'mossgate moved' } as never));
  const ask = routesOf(routes as never);
  expect((await ask('POST', '/api/supersede', { old_path: 'ψ/mossgate.md', old_title: 'mossgate', reason: 'mossgate' }, headersOf('relic'))).status).toBe(201);
  expect(dbMod.sqlite.query('SELECT count(*) AS n FROM supersede_log').get()).toEqual({ n: 2 });
  expect(log()).not.toContain('mossgate');
  expect(dbMod.sqlite.query("SELECT superseded_by AS by FROM oracle_documents WHERE id = 'mossgate-old'").get()).toEqual({ by: 'mossgate-new' });
  await runWithTenant('default', () => handleSupersede(toolContext(), { oldId: 'open-old', newId: 'open-new', reason: 'newer' } as never));
  expect(log()).toContain('open-old');
});
