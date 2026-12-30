// oracle_handoff (vault mode): the handoff goes to the project's folder in the vault. A link there that leads out of
// the vault is refused and nothing is written through it; a real folder is used as before.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { outer, root, tree, vault } from './_learn-vault-kit.ts';
const { handleHandoff } = await import('@/tools/handoff.ts');

const work = (name: string) => {
  const dir = path.join(root, 'work', 'github.com', 'owner', name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const elsewhere = path.join(outer, 'elsewhere');
fs.mkdirSync(elsewhere, { recursive: true });
fs.mkdirSync(path.join(vault, 'github.com', 'owner'), { recursive: true });
fs.symlinkSync(elsewhere, path.join(vault, 'github.com', 'owner', 'linked'));

test('a project folder that is a link out of the vault is refused', async () => {
  const res = await handleHandoff({ repoRoot: work('linked') } as never, { content: 'a handoff', slug: 'one' } as never);
  expect(res.isError).toBe(true);
  expect(tree(elsewhere)).toEqual([]);
});

test('a real project folder gets the handoff', async () => {
  const res = await handleHandoff({ repoRoot: work('plain') } as never, { content: 'a handoff', slug: 'two' } as never);
  expect(JSON.parse(res.content[0].text).success).toBe(true);
  expect(fs.readdirSync(path.join(vault, 'github.com/owner/plain/ψ/inbox/handoff')).some((f) => f.endsWith('_two.md'))).toBe(true);
});
