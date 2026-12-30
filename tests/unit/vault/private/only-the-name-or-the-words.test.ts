// What blocks a sync must be a private note, not a file of everybody that only has the name of a private space in its project,
// or the words of a note a private member saved later.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, seed } from '@tests/_support/note-writers-kit.ts';
import { git, makeRepo, makeVault, put, vault } from './_kit.ts';

const { syncVault } = await import('@/vault/handler.ts');
const day = 86_400_000;
let app: string;
beforeAll(() => { makeVault(); app = makeRepo('app'); put(app, 'ψ/memory/learnings/2026-12-01_open.md', 'open\n'); });
const privateNote = (id: string, content: string, at: number) => {
  seed({ id, sourceFile: `ψ/tenants/relic/memory/learnings/${id}.md`, createdBy: 'oracle_learn', content });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic', created_at = ? WHERE id = ?").run(at, id);
};

test('default learned a note into a project named like the space: its own; a file there nobody vouches for blocks', () => {
  const file = 'github.com/acme/relic/ψ/memory/learnings/2026-12-01_public.md';
  put(vault, file, 'about a public repo\n');
  expect(() => syncVault({ repoRoot: app, dryRun: true })).toThrow('1 file(s) of a private space');
  seed({ id: 'learning_2026-12-01_public', sourceFile: file, createdBy: 'oracle_learn', content: 'about a public repo' });
  expect(syncVault({ repoRoot: app }).dryRun).toBe(false);
});

test('a guide of another machine, in the vault long before a private member saved its words: shared, also after a clone', () => {
  dbMod.setSetting('private_handoffs_before', String(Date.now() - day / 2)); // the member's note is from before the private spaces had folders of their own
  const guide = 'github.com/other/box/ψ/memory/learnings/guide.md', text = 'the guide everybody has\n';
  const old = new Date(Date.now() - 90 * day).toISOString();
  put(vault, guide, text);
  git(vault, 'add', '--', guide);
  Bun.spawnSync(['git', 'commit', '-q', '-m', 'guide'], { cwd: vault, env: { ...process.env, GIT_COMMITTER_DATE: old, GIT_AUTHOR_DATE: old } });
  privateNote('saved-guide', text, Date.now() - day);
  fs.utimesSync(path.join(vault, guide), new Date(), new Date()); // what a clone does
  expect(() => syncVault({ repoRoot: app, dryRun: true })).not.toThrow();
  put(vault, 'github.com/other/box/ψ/memory/learnings/new-copy.md', text); // put there after the note: a copy of it
  expect(() => syncVault({ repoRoot: app, dryRun: true })).toThrow('1 file(s) of a private space');
  fs.unlinkSync(path.join(vault, 'github.com/other/box/ψ/memory/learnings/new-copy.md'));
});

test('a private member quotes a file of today, which is in no commit yet: that stops no sync', () => {
  const file = 'ψ/memory/learnings/2026-12-04_today.md', text = 'the words of today, which somebody wrote for everybody\n';
  put(app, file, text);
  privateNote('todays-quote', text, Date.now());
  syncVault({ repoRoot: app });
  expect(fs.readFileSync(path.join(vault, 'github.com/acme/app', file), 'utf-8')).toContain(text);
  expect(() => syncVault({ repoRoot: app, dryRun: true })).not.toThrow();
});

test('a private row with a chosen id names the file and its words were edited: not certain, so it does not go out', () => {
  const file = 'ψ/memory/learnings/plan.md';
  seed({ id: 'my-plan', sourceFile: file, createdBy: 'plugin:x', content: 'the plan' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'my-plan'").run();
  put(app, file, 'the plan, edited by hand since\n');
  syncVault({ repoRoot: app });
  expect(fs.existsSync(path.join(vault, 'github.com/acme/app', file))).toBe(false);
  put(vault, `github.com/acme/app/${file}`, 'the plan, edited by hand since\n');
  expect(() => syncVault({ repoRoot: app, dryRun: true })).toThrow('1 file(s) of a private space');
});
