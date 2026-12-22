// oracle_tools switches a group by writing core names (#3432): the tier-made tool goes and comes with oracle_learn.
import { afterAll, expect, test } from 'bun:test';
import { OFF, ON, freshSwitch, remembers } from '@tests/_support/tier-switch-kit.ts';
import { restoreEnv } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
freshSwitch();

test('disable knowledge, or oracle_learn, hides and refuses oracle_remember; enable brings it back', async () => {
  const { changeTools } = await import('@/routes/settings/tools-apply.ts');
  for (const name of ['knowledge', 'oracle_learn']) {
    expect(changeTools({ disable: [name] }).ok).toBe(true);
    expect(await remembers()).toEqual(OFF);
    expect(changeTools({ enable: [name] }).ok).toBe(true);
    expect(await remembers()).toEqual(ON);
  }
});
