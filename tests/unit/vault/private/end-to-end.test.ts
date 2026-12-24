// Sync, migrate and pull on a made-up git vault with a remote, for short and long notes of two private spaces: the count and
// the sha256 of every note file before and after, and what the remote then holds.
import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { bare, filesIn, git, has, makeRepo, makeVault, privateFiles, projectDir, pushed, put, SECRET, textAt, TEXTS, vault } from './_kit.ts';

const { pullVault, syncVault } = await import('@/vault/handler.ts');
const { migrate } = await import('@/vault/migrate.ts');
const OPEN = ['ψ/memory/learnings/2026-12-01_open.md', 'ψ/memory/retrospectives/2026-12/01/10.00_open.md', 'ψ/inbox/handoff/2026-12-01_10-00_open.md', 'ψ/memory/resonance/open.md'];
const shas = (files: Map<string, string>) => [...files.values()].sort();
const inVault = (repo: string, file: string) => (file.includes('resonance') ? file : `github.com/acme/${path.basename(repo)}/${file}`);

beforeAll(makeVault);

for (const [length, text] of Object.entries(TEXTS)) {
  const filled = (name: string) => {
    const repo = makeRepo(`${name}-${length}`);
    for (const file of OPEN) put(repo, file, text(`open ${name} ${path.basename(file)}`));
    return { repo, files: [...privateFiles(repo, 'relic', text), ...privateFiles(repo, 'cove', text)] };
  };

  test(`sync, ${length} notes: every file stays, the open ones are pushed, no private word is`, () => {
    const { repo } = filled('sync');
    const before = filesIn(repo);
    expect(before.size).toBe(OPEN.length + 10); // four files and a .gitignore for each private space
    expect(syncVault({ repoRoot: repo })).toMatchObject({ dryRun: false, deleted: 0, leftOut: 10 });
    expect(filesIn(repo)).toEqual(before);
    syncVault({ repoRoot: repo });
    expect(filesIn(repo)).toEqual(before);
    for (const file of OPEN) expect(git(bare, 'ls-tree', '-r', '--name-only', 'HEAD')).toContain(inVault(repo, file));
    expect(pushed()).not.toMatch(SECRET);
  });

  test(`a private file an old sync pushed, ${length}: the sync is blocked until the owner took it out, the local one stays`, () => {
    const repo = projectDir(`sync-${length}`), file = 'ψ/memory/learnings/2026-12-01_hushrelic-row.md';
    const before = filesIn(repo);
    put(vault, inVault(repo, file), textAt(repo, file));
    git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', 'old'); git(vault, 'push', '-q');
    expect(() => syncVault({ repoRoot: repo })).toThrow('1 file(s) of a private space');
    expect(has(vault, inVault(repo, file))).toBe(true);
    Bun.spawnSync(['rm', path.join(vault, inVault(repo, file))]);
    expect(syncVault({ repoRoot: repo })).toMatchObject({ deleted: 0, takenOut: 1 });
    expect(filesIn(repo)).toEqual(before);
    // back to a remote that never had it, for the tests that follow
    git(vault, 'reset', '-q', '--keep', 'HEAD~2');
    git(bare, 'update-ref', 'HEAD', git(vault, 'rev-parse', 'HEAD').trim());
    git(vault, 'fetch', '-q');
  });

  test(`migrate with the link, ${length} notes: the ψ with private files stays whole, the open one is replaced and kept`, () => {
    const { repo } = filled('migrate');
    const open = makeRepo(`plain-${length}`);
    put(open, OPEN[0]!, text('open plain'));
    const before = filesIn(repo, open), vaultBefore = filesIn(vault);
    const result = migrate({ dryRun: false, symlink: true });
    const after = filesIn(repo, open);
    expect(result.symlinked).toContain(`github.com/acme/plain-${length}`);
    expect(result.notSymlinked?.join('\n')).toContain(`github.com/acme/migrate-${length}: ψ stays a folder, 10 file(s)`);
    for (const [file, sha] of before) if (file.startsWith(repo)) expect(after.get(file)).toBe(sha);
    const left = shas(after);
    for (const sha of before.values()) expect(left).toContain(sha);
    expect(left.length).toBe(before.size + 1); // the .gitignore beside the old ψ
    for (const [file] of vaultBefore) expect(filesIn(vault).has(file)).toBe(true);
    expect(textAt(open, OPEN[0]!)).toContain('open plain');
    expect(git(bare, 'ls-tree', '-r', '--name-only', 'HEAD')).not.toMatch(SECRET);
    expect(git(bare, 'grep', '-l', '-e', 'open plain', 'HEAD')).toContain('plain');
  });

  test(`pull, ${length} notes, from a vault that holds the private files: no file changes, none comes back`, () => {
    const repo = projectDir(`migrate-${length}`);
    const files = filesIn(repo);
    const taken = 'ψ/memory/learnings/2026-12-01_hushcove-row.md', kept = textAt(repo, taken);
    for (const file of [taken, 'ψ/memory/learnings/2026-12-01_trace-hushrelic.md']) put(vault, inVault(repo, file), textAt(repo, file));
    Bun.spawnSync(['rm', path.join(repo, taken)]); // the owner moved it elsewhere
    const before = filesIn(repo);
    expect(() => pullVault({ repoRoot: repo })).toThrow('2 file(s) of a private space');
    expect(has(repo, taken)).toBe(false);
    const after = filesIn(repo);
    expect([...after.keys()].filter((file) => !before.has(file) && !/resonance/.test(file))).toEqual([]);
    for (const [file, sha] of before) if (!OPEN.some((open) => file.endsWith(open))) expect(after.get(file)).toBe(sha);
    for (const file of OPEN) expect(textAt(repo, file)).toContain('open migrate');
    put(repo, taken, kept);
    expect(filesIn(repo).size).toBeGreaterThanOrEqual(files.size);
    for (const file of [taken, 'ψ/memory/learnings/2026-12-01_trace-hushrelic.md']) Bun.spawnSync(['rm', path.join(vault, inVault(repo, file))]);
  });
}
