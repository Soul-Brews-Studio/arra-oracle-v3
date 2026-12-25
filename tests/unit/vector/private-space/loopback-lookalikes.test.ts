// The private embedder must be a plain http address on this machine (#3436). A name is refused: it is a lookup.
import { expect, test } from 'bun:test';
import { PrivateEmbedder } from '@/vector/private-embedder.ts';
import { loopbackOrigin } from '@/vector/private-vector-space.ts';

test.each([
  ['http://127.0.0.1:11434', 'http://127.0.0.1:11434'], [' http://127.0.0.1:11434/ ', 'http://127.0.0.1:11434'],
  ['http://[::1]:11434', 'http://[::1]:11434'], ['http://127.1:11434', 'http://127.0.0.1:11434'],
])('accepted: %s', (raw, origin) => { expect(loopbackOrigin(raw)).toBe(origin); });

test.each([
  undefined, '', 'nonsense', '127.0.0.1:11434',
  'http://localhost:11434', 'http://0.0.0.0:11434', 'http://127.0.0.2:11434', 'http://[::]:11434', 'http://[::ffff:127.0.0.1]:11434',
  'http://127.0.0.1.embed.test:11434', 'http://127.0.0.1@embed.test:11434', 'http://embed.test:11434#127.0.0.1',
  'http://user:pass@127.0.0.1:11434', 'http://user@127.0.0.1:11434', 'http://127.0.0.1:11434/api', 'http://127.0.0.1:11434//embed.test',
  'http://127.0.0.1:11434/?to=embed.test', 'http://127.0.0.1:11434/#x',
  'http://127.0.0.1', 'http://127.0.0.1:80', 'https://127.0.0.1:11434', 'ftp://127.0.0.1:11434', 'unix:///tmp/embed.sock',
])('refused: %s', (raw) => {
  expect(loopbackOrigin(raw)).toBeUndefined();
  expect(() => new PrivateEmbedder(raw ?? '', 'fake-embed')).toThrow('not a loopback address');
});
