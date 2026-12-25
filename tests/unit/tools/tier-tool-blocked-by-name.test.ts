// A tier's tool may be switched off by its own name (#3432), and the block survives other switching.
import { afterAll, expect, test } from 'bun:test';
import { OFF, ON, freshSwitch, remembers, switchFile } from '@tests/_support/tier-switch-kit.ts';
import { restoreEnv, saveTierList, decisionTier } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
freshSwitch();

test('disable oracle_remember by name, keep it through another change, enable it again', async () => {
  const { changeTools } = await import('@/routes/settings/tools-apply.ts');
  const off = changeTools({ disable: ['oracle_remember'] });
  expect(off.ok && off.body.changed).toEqual({ enabled: [], disabled: ['oracle_remember'] });
  changeTools({ disable: ['oracle_reflect'] });
  expect(switchFile().disabled_tools).toEqual(['oracle_reflect', 'oracle_remember']);
  expect(await remembers()).toEqual(OFF);
  changeTools({ enable: ['oracle_remember'] });
  expect(await remembers()).toEqual(ON);
});

test('a tool of a tier an admin added is a known name too; a made-up one is not', async () => {
  const { changeTools } = await import('@/routes/settings/tools-apply.ts');
  saveTierList((tiers) => [...tiers, decisionTier]);
  expect(changeTools({ disable: ['oracle_decide'] }).ok).toBe(true);
  expect(changeTools({ disable: ['oracle_nothing'] }).ok).toBe(false);
});
