// With a vault repo set up a tool writes into its project folder, which is pushed. A private space's own folder comes first.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ctx, dbMod, learn, outer, repo, tree, vaultFiles } from './_learn-vault-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { handleLearn } = await import('@/tools/learn.ts');
const { handleHandoff } = await import('@/tools/handoff.ts');
const now = Date.now();
for (const space of ['relic', 'cedar']) dbMod.sqlite.query("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run(space, space, now, now);
const inRepo = (file: string) => (path.isAbsolute(file) ? path.relative(repo, file) : file);
const fileOf = (res: unknown) => (JSON.parse((res as { content: { text: string }[] }).content[0]!.text) as { file: string }).file;

let before: string[];
beforeEach(() => { before = tree(outer); });

const PRIVATE: Record<string, () => Promise<string>> = {
  oracle_learn: async () => (await learn({ pattern: 'the hushword mast' })).out.file!,
  'oracle_learn with a project': async () => (await learn({ pattern: 'the hushword sail', project: 'github.com/acme/widgets' })).out.file!,
  'a plugin\'s learn with its own id and file': async () => fileOf(await handleLearn(ctx, { pattern: 'the hushword oar' } as never, { id: 'plugin-note', sourceFile: 'ψ/memory/session-summaries/hushword.md' })),
  oracle_handoff: async () => fileOf(await handleHandoff(ctx, { content: 'the hushword rope' } as never)),
};
for (const [name, write] of Object.entries(PRIVATE)) test(`${name} in a private space: no file in the vault`, async () => {
  const file = inRepo(await runWithTenant('relic', write));
  expect(file).toStartWith('ψ/tenants/relic/');
  expect(file).not.toContain('hushword');
  expect(fs.readFileSync(path.join(repo, file), 'utf-8')).toContain('the hushword');
  expect(tree(outer)).toEqual(before);
});

test('a handoff of a named space goes to its own inbox, not to the vault', async () => {
  const file = await runWithTenant('cedar', PRIVATE.oracle_handoff!);
  expect(file).toStartWith('ψ/tenants/cedar/inbox/handoff/');
  expect(tree(outer)).toEqual(before);
});

test('the default space still writes into the vault', async () => {
  await learn({ pattern: 'an open mast' });
  await handleHandoff(ctx, { content: 'an open rope' } as never);
  expect(vaultFiles().length).toBe(2);
});
