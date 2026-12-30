// A path under ~/.ssh, ~/.config, ~/.aws or ~/.gnupg is refused whatever it is called and however it is indexed.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isReadablePath } from '@/server/readable-path.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const home = fs.realpathSync(tempDir('arra-home-'));
const savedHome = process.env.HOME;
process.env.HOME = home; // a stand-in home: the real one is never touched
afterAll(() => { process.env.HOME = savedHome; });

test.each(['.ssh/notes.md', '.config/notes.md', '.config/gh/hosts.yml', '.aws/notes.md', '.gnupg/notes.md', '.ssh/ψ/notes.md'])('~/%s is refused', (rel) => {
  const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x');
  expect(isReadablePath(f, { roots: [home], requested: `ψ/${rel}`, indexed: () => true })).toBe(false);
  expect(isReadablePath(f, { roots: [home], requested: f, indexed: () => true })).toBe(false);
});
