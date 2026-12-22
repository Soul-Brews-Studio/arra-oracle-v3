// A psi segment must survive normalisation: 'repo/psi/../x' names x, not a note, and any '..' in the requested path is refused.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isReadablePath } from '@/server/readable-path.ts';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-dotdot-')));
const file = (rel: string) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };
file('github.com/o/r/ψ/memory/a.md'); file('github.com/o/r/src/secret.ts');

test.each(['github.com/o/r/ψ/../src/secret.ts', 'github.com/o/r/ψ/memory/../../src/secret.ts', 'github.com/o/r/ψ/../ψ/memory/a.md', '../ψ/x'])('%s is refused', (requested) => {
  expect(isReadablePath(path.join(dir, 'github.com/o/r/src/secret.ts'), { requested, indexed: () => true })).toBe(false);
  expect(isReadablePath(path.join(dir, 'github.com/o/r/ψ/memory/a.md'), { requested })).toBe(false);
});

test('the same note without ..  is readable', () => {
  expect(isReadablePath(path.join(dir, 'github.com/o/r/ψ/memory/a.md'), { requested: 'github.com/o/r/ψ/memory/a.md' })).toBe(true);
});
