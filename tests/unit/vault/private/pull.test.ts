// A vault may hold private files from a sync made before they were left out. A pull is blocked by them, also when the
// move command took them out of the shared folder since, and it never writes over an edit the vault does not have.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { seed } from '@tests/_support/note-writers-kit.ts';
import { filesIn, git, has, makeRepo, makeVault, movedAway, privateFiles, put, textAt, vault } from './_kit.ts';

const { pullVault } = await import('@/vault/handler.ts');
const { ensureFrontmatterProject } = await import('@/vault/path-mapping.ts');
const PROJECT = 'github.com/acme/app', home = path.join(vault, PROJECT);
const at = (name: string) => `ψ/memory/learnings/2026-12-01_${name}.md`;
let app: string, files: string[];

beforeAll(() => {
  makeVault();
  app = makeRepo('app');
  files = [...privateFiles(app, 'relic'), ...privateFiles(app, 'cove')];
  for (const file of files) put(home, file, ensureFrontmatterProject(textAt(app, file), PROJECT)); // as an old sync stored them
  put(home, at('renamed'), textAt(app, 'ψ/memory/learnings/2026-12-01_trace-hushcove.md')); // the same bytes under another name
  put(home, 'ψ/memory/tier-overrides.json', '{"ψ/memory/learnings/2026-12-01_hushrelic-row.md":"core"}');
  put(home, at('open'), 'open, from the vault\n');
  put(home, at('edited'), 'first text\n');
  git(vault, 'add', '-A', '-f'); git(vault, 'commit', '-q', '-m', 'an old sync'); git(vault, 'push', '-q');
});

const shared = () => files.filter((file) => !file.startsWith('ψ/tenants/'));
const refused = () => { try { pullVault({ repoRoot: app }); } catch (error) { return (error as { files: string[] }).files; } return []; };

test('before the move: nothing is pulled while they lie there; the open notes are when the owner took them out', () => {
  const texts = shared().map((file) => textAt(app, file)), before = filesIn(app);
  expect(refused()).toEqual(files.map((file) => `${PROJECT}/${file}`).sort()); // not `renamed`: before the move nothing knows a trace's words under another name
  expect(filesIn(app)).toEqual(before);
  for (const file of files) fs.unlinkSync(path.join(home, file));
  expect(pullVault({ repoRoot: app })).toMatchObject({ files: 3, leftOut: 1 });
  expect(shared().map((file) => textAt(app, file))).toEqual(texts);
  expect(has(app, 'ψ/memory/tier-overrides.json')).toBe(false);
});

test('after the move: an old name, or the same bytes under another name, blocks the pull', () => {
  const old = shared(), trace = 'ψ/memory/learnings/2026-12-01_trace-hushrelic.md';
  for (const file of old) { put(home, file, ensureFrontmatterProject(textAt(app, file), PROJECT)); movedAway(app, /relic/.test(file) ? 'relic' : 'cove', file); }
  Bun.spawnSync(['rm', path.join(app, at('renamed'))]);
  put(home, trace, 'other words, written into the old copy since\n');
  // an index run's copy row of default, with the creator the file named: no note of default's own
  seed({ id: 'learning_2026-12-01_trace-hushrelic_0', sourceFile: trace, createdBy: 'oracle_learn' });
  expect(refused()).toEqual([...old, at('renamed')].map((file) => `${PROJECT}/${file}`).sort());
  for (const file of [...old, at('renamed')]) expect([file, has(app, file)]).toEqual([file, false]);
  for (const file of [...old, at('renamed')]) fs.unlinkSync(path.join(home, file));
  pullVault({ repoRoot: app });
  expect(textAt(app, at('open'))).toContain('open, from the vault');
});

test('a note of the default space under a freed name is its own: it is pulled', () => {
  const freed = 'ψ/memory/learnings/2026-12-01_trace-hushrelic.md';
  put(home, freed, 'words of the default space\n');
  seed({ id: 'learning_2026-12-01_trace-hushrelic', sourceFile: freed, createdBy: 'oracle_learn', content: 'words of the default space\n' });
  pullVault({ repoRoot: app });
  expect(textAt(app, freed)).toBe('words of the default space\n');
});

test('a local edit the vault never had stays; a text it had is brought up to date', () => {
  put(app, at('edited'), 'an edit made here\n');
  put(home, at('edited'), 'second text\n');
  expect(pullVault({ repoRoot: app }).kept).toBe(1);
  expect(textAt(app, at('edited'))).toBe('an edit made here\n');
  put(app, at('edited'), 'first text\n');
  expect(pullVault({ repoRoot: app }).kept).toBeUndefined();
  expect(textAt(app, at('edited'))).toBe('second text\n');
});
