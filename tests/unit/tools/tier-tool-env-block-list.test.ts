// ORACLE_DISABLED_TOOLS blocks a tier-made tool by name, and with oracle_learn (#3432).
import { afterAll, expect, test } from 'bun:test';
import { OFF, freshSwitch, remembers } from '@tests/_support/tier-switch-kit.ts';
import { restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

afterAll(restoreEnv);
freshSwitch();

test('either name hides and refuses it', async () => {
  for (const list of ['oracle_remember', 'oracle_learn', 'oracle_learn,oracle_remember']) {
    const undo = setEnv({ ORACLE_DISABLED_TOOLS: list });
    expect(await remembers()).toEqual(OFF);
    undo();
  }
});
