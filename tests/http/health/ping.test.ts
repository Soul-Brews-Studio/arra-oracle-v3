import { expect, test } from 'bun:test';
import pingRoute from '../../../src/routes/health/ping.ts';

// The header chip pings this every few seconds, so it must answer without work (it used to ping /api/stats).
test('GET /api/ping answers ok without touching the database', async () => {
  const response = await pingRoute.handle(new Request('http://local/api/ping'));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test('the ping route imports nothing that opens the database', async () => {
  const source = await Bun.file(new URL('../../../src/routes/health/ping.ts', import.meta.url)).text();
  expect(source).not.toMatch(/from ['"][^'"]*(db|sqlite|vector)[^'"]*['"]/);
});
