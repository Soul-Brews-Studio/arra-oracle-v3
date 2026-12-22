// In HTTP-proxy mode the list lives on the owning server: it is compared around this process's own oracle_tier_set (#3432).
import { afterAll, expect, test } from 'bun:test';
import { defaultTiers, restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { noticingTierTools } from '@/mcp/tier-notify.ts';
import { onTierToolsChanged } from '@/tiers/tool-changes.ts';

let tiers = defaultTiers();
const owner = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json({ tiers }) });
afterAll(() => { owner.stop(true); restoreEnv(); });

test('a proxied tier_set that switches a tool tier off announces it; one that changes no tool does not', async () => {
  const base = `http://127.0.0.1:${owner.port}`;
  let told = 0;
  const stop = onTierToolsChanged(() => { told += 1; });
  await noticingTierTools(base, 'oracle_tier_set', async () => { tiers = tiers.map((t) => (t.key === 'retro' ? { ...t, label: 'R' } : t)); });
  expect(told).toBe(0);
  await noticingTierTools(base, 'oracle_tier_set', async () => { tiers = tiers.map((t) => (t.key === 'memory' ? { ...t, enabled: false } : t)); });
  expect(told).toBe(1);
  stop();
});
