// ORACLE_ENABLED_TOOLS is a strict allow-list (#3432): a tier-made tool is served only when it is named there.
import { afterAll, expect, test } from 'bun:test';
import { OFF, ON, freshSwitch, remembers } from '@tests/_support/tier-switch-kit.ts';
import { restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

afterAll(restoreEnv);
freshSwitch();

test('not named: hidden and refused, even with oracle_learn allowed; named: served', async () => {
  for (const [list, expected] of [
    ['oracle_search,oracle_read', OFF], ['oracle_search,oracle_learn', OFF], ['oracle_search,oracle_remember', ON],
  ] as const) {
    const undo = setEnv({ ORACLE_ENABLED_TOOLS: list });
    expect(await remembers()).toEqual(expected);
    undo();
  }
});
