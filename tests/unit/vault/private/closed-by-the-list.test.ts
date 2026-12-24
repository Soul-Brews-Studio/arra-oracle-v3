// What nothing but the list of closed notes names (src/indexer/closed-notes.ts) stays at home too: an old hand-off that does not say whose it is. And a
// commit that waits with the words of a private note is refused by its date: words that were there before the note are somebody else's.
import { beforeAll, expect, test } from 'bun:test';
import { dbMod, repoRoot, seed, write } from '@tests/_support/note-writers-kit.ts';
import { longText } from '@tests/_support/space-notes-kit.ts';
import { git, has, headFiles, makeRepo, makeVault, privateFiles, pushed, put, SECRET, vault } from './_kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { privateFilesToPush } from '@/vault/git-history.ts';
import { privateFilesOf } from '@/vault/private-copies.ts';
import { syncVault } from '@/vault/handler.ts';

const { sqlite } = dbMod, OLD = 'ψ/inbox/handoff/2026-12-01_10-00_hushrelic-plan.md', WORDS = '# Plan\n\nhushrelic: the plan for the week, nothing more\n';
let app: string;
beforeAll(() => { makeVault(); app = makeRepo('app'); privateFiles(app, 'relic'); });

test('an old hand-off that does not say whose it is: no sync takes it along, and a push refuses it', () => {
  write(OLD, WORDS); put(app, OLD, WORDS); put(app, 'ψ/memory/learnings/2026-12-02_harbor.md', 'an open harbor\n');
  refreshClosed(sqlite, repoRoot);
  expect([...privateFilesOf(sqlite, [{ relativePath: OLD, content: WORDS }, { relativePath: `github.com/acme/app/${OLD}`, content: WORDS }]).values()]).toEqual(['note', 'note']);
  syncVault({ repoRoot: app });
  expect(headFiles()).toContain('2026-12-02_harbor.md');
  expect([headFiles().includes('hushrelic'), pushed().match(SECRET), has(app, OLD)]).toEqual([false, null, true]);
  put(vault, `github.com/acme/app/${OLD}`, WORDS); git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', 'by hand');
  expect(privateFilesToPush(sqlite, vault)).toEqual([`github.com/acme/app/${OLD}`]);
  git(vault, 'rm', '-q', `github.com/acme/app/${OLD}`); git(vault, 'commit', '-q', '-m', 'out'); git(vault, 'update-ref', 'refs/remotes/origin/HEAD', 'HEAD');
});

test.each([['before', '2026-10-01T10:00:00Z', false], ['after', '2026-12-05T10:00:00Z', true]] as const)('words in a commit from %s the private note', (when, date, refused) => {
  const text = longText(`lee-${when}`), id = `learning_2026-12-03_${when}`, name = `pages/${when}.md`;
  seed({ id, sourceFile: `ψ/memory/learnings/2026-12-03_${when}.md`, createdBy: 'oracle_learn', content: text });
  sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic', created_at = ?1, indexed_at = ?1 WHERE id = ?2").run(Date.parse('2026-12-03T10:00:00Z'), id);
  put(vault, name, text); git(vault, 'add', '-A');
  process.env.GIT_COMMITTER_DATE = date;
  try { git(vault, 'commit', '-q', '-m', when); } finally { delete process.env.GIT_COMMITTER_DATE; }
  expect(privateFilesToPush(sqlite, vault)).toEqual(refused ? [name] : []);
  git(vault, 'update-ref', 'refs/remotes/origin/HEAD', 'HEAD'); // as if it was pushed
});
