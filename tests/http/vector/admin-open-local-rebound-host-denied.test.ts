// Open local mode needs a loopback Host header (#3388): a DNS-rebound page reaches 127.0.0.1 under its own name, with a same-origin Sec-Fetch-Site.
import { expect, test } from 'bun:test';
import { LOOPBACK, write } from './admin-kit.ts';

const REBOUND = { ...LOOPBACK, host: 'rebind.evil.example:47778', 'sec-fetch-site': 'same-origin' };

test('open local mode: a write under another Host name is refused', async () => {
  const res = await write({}, REBOUND);
  expect(res.status).toBe(401);
});

test('open local mode: localhost, 127.0.0.1 and [::1] Hosts are the owner', async () => {
  for (const host of ['localhost:47778', '127.0.0.1:47778', '[::1]:47778', 'localhost']) {
    expect((await write({}, { ...LOOPBACK, host })).status).toBe(200);
  }
});

test('open local mode: a look-alike Host is refused', async () => {
  for (const host of ['localhost.evil.example', '127.0.0.1.evil.example:1', 'evil.example']) {
    expect((await write({}, { ...LOOPBACK, host })).status).toBe(401);
  }
});
