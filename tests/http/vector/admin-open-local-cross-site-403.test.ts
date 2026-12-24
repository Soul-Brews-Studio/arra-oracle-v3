// Open local mode has no credential, so a web page the owner opens could POST to 127.0.0.1. Writes get the cross-site check (#3383).
import { expect, test } from 'bun:test';
import { LOOPBACK, send, write } from './admin-kit.ts';

test('a loopback write with sec-fetch-site: cross-site is 403', async () => {
  expect((await write({}, { ...LOOPBACK, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
});

test('a loopback write whose Origin is another host is 403', async () => {
  expect((await write({}, { ...LOOPBACK, origin: 'https://evil.test', host: 'localhost' })).status).toBe(403);
});

test('sec-fetch-site: same-origin (the Vite dev page) passes', async () => {
  expect((await write({}, { ...LOOPBACK, 'sec-fetch-site': 'same-origin', origin: 'http://localhost:3000', host: 'localhost:3000' })).status).toBe(200);
});

test('a cross-site read is not refused by this check', async () => {
  expect((await send({}, 'GET', '/api/vector/config', { ...LOOPBACK, 'sec-fetch-site': 'cross-site' })).status).toBeLessThan(500);
});

test('plain loopback curl with no headers still gets 2xx', async () => {
  expect((await write({}, LOOPBACK)).status).toBe(200);
});
