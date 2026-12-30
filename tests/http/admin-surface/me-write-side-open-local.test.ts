// Open local mode, through the mounted server (#3388): GET /api/connect/me answers storeAdmin for a WRITE from the same caller, so Studio
// shows its admin controls only where pressing one would pass. A Studio served from another origin (hosted, or the Vite dev port) reads
// the box but its writes are refused as cross-site: it must be told false, not shown buttons that fail.
import { expect, test } from 'bun:test';
import { DEV, HOSTED, mount } from './mounted.ts';

const { me, write } = await mount();
const BOX = 'localhost:47778';
const refused = async (headers: Record<string, string>) => [401, 403].includes((await write(BOX, headers)).status);

test('the Studio the box serves itself (same origin, loopback) is storeAdmin, and its write passes the gate', async () => {
  const page = { origin: `http://${BOX}`, 'sec-fetch-site': 'same-origin' };
  expect((await me(BOX, page)).storeAdmin).toBe(true);
  expect(await refused(page)).toBe(false);
});

test('the hosted Studio (allow-listed Origin, cross-site) is not storeAdmin, and its write is the 403 it was told about', async () => {
  const page = { origin: HOSTED, 'sec-fetch-site': 'cross-site' };
  expect((await me(BOX, page)).storeAdmin).toBe(false);
  expect((await write(BOX, page)).status).toBe(403);
});

test('the Vite dev page (allow-listed Origin, same-site but another origin) is not storeAdmin either', async () => {
  const page = { origin: DEV, 'sec-fetch-site': 'same-site' };
  expect((await me(BOX, page)).storeAdmin).toBe(false);
  expect((await write(BOX, page)).status).toBe(403);
});

test('another Origin with no Sec-Fetch-Site (an old browser) is not storeAdmin', async () => {
  expect((await me(BOX, { origin: HOSTED })).storeAdmin).toBe(false);
  expect((await write(BOX, { origin: HOSTED })).status).toBe(403);
});

test('no Origin at all (a CLI on this machine) is storeAdmin, and its write passes the gate', async () => {
  expect((await me(BOX)).storeAdmin).toBe(true);
  expect(await refused({})).toBe(false);
});
