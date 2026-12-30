/** An agent may keep something in a space of its own. Where no shell ever named a private space, that closes nothing. (Where one did: read-private.test.ts.) */
import { expect, test } from 'bun:test';
import { change } from '@tests/_support/own-index.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('what lies in another space closes nothing where no shell ever named a private one', async () => {
  const here = ownArra('other-spaces');
  await here.arra(['remember', 'The well is dry.']);
  change(here, "INSERT INTO trace_log (trace_id, query, tenant_id, created_at, updated_at) VALUES ('t1', 'x', 'team', 1, 1)"); // `oracle_trace`, with all tools
  expect((await here.arra(['how is the well'])).out).toStartWith('The well is dry.');
});
