// No credential configured at all: a caller on this machine (no tailnet login) may write.
import { expect, test } from 'bun:test';
import { LOOPBACK, write } from './admin-kit.ts';

test('open local mode: a loopback write is allowed', async () => {
  expect((await write({}, LOOPBACK)).status).toBe(200);
});

test('open local mode: a write with no peer stamp (in-process) is allowed', async () => {
  expect((await write({})).status).toBe(200);
});
