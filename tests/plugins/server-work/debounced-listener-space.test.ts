// A debounced core listener runs later. It still acts in the space of its event, and events of two spaces are two runs.
import { expect, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { startCoreListeners } from '@/plugins/core-listeners.ts';
import { createHostEvents } from '@/plugins/sdk/events.ts';

const heard: string[] = [];
const listen = () => startCoreListeners([{
  owner: 'teller', topic: 'teller:said', parse: (n) => n as number,
  handle: (n: number) => { heard.push(`${n} in ${currentTenantId() ?? 'none'}`); },
  debounce: { ms: 20, key: () => 'one key' },
}]);
const say = (space: string | undefined, n: number) => runWithTenant(space, () => createHostEvents('teller').emit('said', n));

test.each(['its timer', 'flush'])('run by %s', async (by) => {
  heard.length = 0;
  const listeners = listen();
  await say('cedar', 1); await say('maple', 2); await say(undefined, 3); await say('cedar', 4);
  if (by === 'flush') await runWithTenant('birch', () => listeners.flush()); else await Bun.sleep(80);
  await listeners.stop();
  expect(heard).toEqual(['4 in cedar', '2 in maple', '3 in none']);
});
