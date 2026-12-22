// A path under ~/.ssh, ~/.config, ~/.aws or ~/.gnupg is refused whatever it is called and however it is indexed.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isReadablePath } from '@/server/readable-path.ts';

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-home-')));
const savedHome = process.env.HOME;
process.env.HOME = home; // a stand-in home: the real one is never touched
afterAll(() => { process.env.HOME = savedHome; });

test.each(['.ssh/notes.md', '.config/notes.md', '.config/gh/hosts.yml', '.aws/notes.md', '.gnupg/notes.md', '.ssh/ψ/notes.md'])('~/%s is refused', (rel) => {
  const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x');
  expect(isReadablePath(f, { requested: `ψ/${rel}`, indexed: () => true })).toBe(false);
  expect(isReadablePath(f, { requested: f, indexed: () => true })).toBe(false);
});
