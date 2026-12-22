// No other program answers a test's own server (tests/preload-own-data-dir.ts, #3481).
import { expect, test } from 'bun:test';

const answer = (text: string) => () => new Response(text);

test('a test server listens on 127.0.0.1, and never shares a port with a program that has it there', async () => {
  const other = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: answer('the other program') });
  try {
    expect(() => Bun.serve({ port: other.port, fetch: answer('the test') })).toThrow('in use');
    const own = Bun.serve({ port: 0, fetch: answer('the test') });
    try {
      expect(own.hostname).toBe('127.0.0.1');
      for (const host of ['127.0.0.1', 'localhost']) expect(await (await fetch(`http://${host}:${own.port}/`)).text()).toBe('the test');
    } finally { await own.stop(true); }
  } finally { await other.stop(true); }
});

test('a host that a test names is kept', async () => {
  const server = Bun.serve({ hostname: '0.0.0.0', port: 0, fetch: answer('all') });
  try { expect(server.hostname).toBe('0.0.0.0'); } finally { await server.stop(true); }
});
