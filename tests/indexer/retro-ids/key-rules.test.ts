import { expect, test } from 'bun:test';
import { retroIdKey } from '@/indexer/retro-id-key.ts';

test('the key starts at github.com/<Org>/<repo>/ψ with the original case, and a root-level file keeps its relative path', () => {
  // anchored from the absolute path, whatever the root was
  expect(retroIdKey('ψ/memory/retrospectives/a.md', '/srv/x/github.com/Acme/One/ψ/memory/retrospectives/a.md'))
    .toBe('github.com/Acme/One/ψ/memory/retrospectives/a');
  expect(retroIdKey('github.com/Acme/One/ψ/memory/retrospectives/a.md', '/other/root/github.com/Acme/One/ψ/memory/retrospectives/a.md'))
    .toBe('github.com/Acme/One/ψ/memory/retrospectives/a');
  // no absolute path: the relative path is anchored the same way
  expect(retroIdKey('github.com/Acme/One/ψ/memory/retrospectives/a.md')).toBe('github.com/Acme/One/ψ/memory/retrospectives/a');
  // no project segment: root-relative, "/" separated
  expect(retroIdKey('ψ/memory/retrospectives/a.md', '/srv/plain/ψ/memory/retrospectives/a.md')).toBe('ψ/memory/retrospectives/a');
  // NFC: a decomposed é and a composed é are one key
  expect(retroIdKey('ψ/memory/retrospectives/caf\u0065\u0301.md')).toBe('ψ/memory/retrospectives/caf\u00e9');
});
