// Health stays fast: tailscale is asked once at startup, and every later health call reads the cached answer
// (no process spawn per request). A binary that is missing falls through to the next candidate.
import { expect, test } from 'bun:test';
import { machineInfo, startTailnetProbe, tailnetName } from '@/runtime/machine.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

test('one probe at startup; ten health calls spawn nothing more, and report what it found', async () => {
  const asked: string[] = [];
  await startTailnetProbe(async (bin) => {
    asked.push(bin);
    if (bin === 'tailscale') throw new Error('ENOENT');       // not on the PATH: the app binary is tried next
    return JSON.stringify({ Self: { DNSName: 'box.tail1234.ts.net.' } });
  });
  expect(asked).toHaveLength(2);
  expect(tailnetName()).toBe('box.tail1234.ts.net');

  const app = createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
    vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
    embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
    entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }),
    pluginStatuses: () => [],
  } as any);
  for (let i = 0; i < 10; i += 1) {
    const body = await (await app.handle(new Request('http://127.0.0.1/api/health'))).json() as Record<string, any>;
    expect(body.machine).toEqual(machineInfo());
    expect(body.machine.tailnet).toBe('box.tail1234.ts.net');
  }
  expect(asked).toHaveLength(2);
});
