/**
 * Every file of src/ and scripts/ that writes files or lists a folder either asks whose a note file is, or is here with the
 * reason it need not. The first hole of private spaces was a tool that wrote its file into the shared folder; the next ones
 * were a sync, an export and a script that walked it. A new one fails this test until somebody has thought about it.
 *
 * It sees a file, not a call: a file that asks once is trusted for the rest.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const TOUCHES = /\b(?:(?:writeFile|copyFile|cp|rename|appendFile|readdir|opendir)(?:Sync)?|createWriteStream|openSync|scanSync|walkFiles|walkMarkdownFiles|getAllMarkdownFiles|readVaultFiles)\(|\bBun\.write\(|\bnew (?:Bun\.)?Glob\(/;
const ASKS = /\b(?:noteFolder|spaceRoot|hiddenFiles|hiddenPlaces|withoutPrivateFiles|privateFilesOf|openNotes|vaultScope|runScope|filesOfOtherSpaces|tenantPathOwner|whoseFile|resolvedFileOwnedElsewhere|mayShare|refusePrivateFiles)\(/;

/** Why a file need not ask, and the files it holds for. */
const NEED_NOT: Record<string, string[]> = {
  'no notes: settings, state, caches, plugins and menus of the server': [
    'src/arra/state.ts', 'src/auth/passkey-store.ts', 'src/catalog/index-cache.ts', 'src/catalog/index-config.ts', 'src/catalog/install-fs.ts', 'src/catalog/install.ts',
    'src/catalog/installed.ts', 'src/catalog/migrate-views.ts', 'src/content-types/api.ts', 'src/content-types/registry.ts', 'src/db/map3d-disk.ts', 'src/menu/custom-store.ts',
    'src/menu/index.ts', 'src/plugins/loader.ts', 'src/plugins/unified-discovery.ts', 'src/process-manager/pid.ts', 'src/routes/plugins/manifest-state.ts',
    'src/routes/plugins/model.ts', 'src/routes/settings/tools-apply.ts', 'src/routes/vector/config-api-utils.ts', 'src/server/start-lock.ts', 'src/vault/sync-lock.ts',
    'src/vector/config.ts', 'src/vector/embedder-identity.ts', 'src/vector/embedder-registry.ts', 'src/arra/init.ts',
    'src/indexer/private-since.ts', 'src/util/state-file.ts',
  ],
  'no notes: tools of this repo': [
    'scripts/bench-middleware.ts', 'scripts/bench-modules.ts', 'scripts/calver.ts', 'scripts/codemod-aliases.ts', 'scripts/export-openapi.ts', 'scripts/gate-core.ts', 'scripts/gen-plugin-sdk.ts',
    'scripts/gen-routes.ts', 'scripts/openthai-fetch.ts', 'scripts/otel-sink.ts', 'scripts/plugin-split-gate-checks.ts', 'scripts/swagger-ui-files.ts', 'src/cli/commands/changelog.ts', 'src/cli/commands/release.ts',
  ],
  'every space on purpose: a backup or a copy of the whole data dir, for the owner of the machine (docs/private-spaces.md)': [
    'src/cli/commands/backup.ts', 'src/cli/commands/data-export.ts', 'src/cli/commands/data-import.ts', 'src/cli/commands/export-legacy.ts', 'src/cli/commands/vectors-dry-run.ts',
    'src/cli/data/copy-db.ts', 'src/cli/data/import-checks.ts', 'src/cli/data/manifest.ts', 'src/cli/data/paths.ts', 'src/cli/data/plan.ts', 'src/indexer/backup-ledger.ts', 'src/indexer/backup.ts',
  ],
  'vector snapshots: refused on a server that holds notes of its own': ['src/arra/snapshot.ts', 'src/arra/snapshot-extract.ts', 'src/arra/status.ts', 'src/arra/history.ts', 'src/arra/hub-client.ts'],
  'refuses inside a private space, or on a server that has one': ['src/arra/retire.ts', 'scripts/psi-ane-index.ts'],
  'writes or reads where its caller, who asked, tells it to': [
    'src/cli/okf/index-gen.ts', 'src/knowledge/handoff.ts', 'src/knowledge/inbox.ts', 'src/routes/learn/safety.ts', 'src/server/readable-path.ts', 'src/tiers/move.ts', 'src/tiers/resolve-all.ts',
    'src/vault/discovery.ts', 'src/vault/replace-with-link.ts', 'src/verify/files.ts', 'src/indexer/note-head.ts',
  ],
  'moves private files into their own folders (the files are picked in private-files.ts)': ['src/cli/notes/move-private.ts', 'src/cli/notes/full-backup.ts', 'src/cli/notes/journal.ts', 'src/cli/notes/take-away.ts', 'src/cli/notes/backup.ts', 'src/cli/notes/undo-move.ts', 'src/cli/notes/unnamed-files.ts', 'src/cli/notes/ownerless.ts'],
  'transcripts go to a space that may keep them (src/huginn/target-space.ts); a markdown file is stored through storeDocuments, which asks': ['src/huginn/capture.ts', 'src/huginn/sweep.ts'],
  'names of folders, repos or vector stores only, no note': ['src/cli/notes/vector-files.ts', 'src/indexer/discovery.ts', 'src/indexer/project-pages.ts', 'src/indexer/scan.ts', 'src/middleware/space-dir.ts', 'src/own/private-ground.ts', 'src/vault/cli.ts', 'src/vault/ghq.ts', 'src/vault/private-setting.ts'],
  'an arra of your own (docs/OWN-ARRA.md): it writes only below its own folder and into one packed file; src/own/walk.ts, which it reads folders with, opens no folder of a private space': [
    'src/own/again.ts', 'src/own/arrived.ts', 'src/own/forget.ts', 'src/own/friend/made-up-arra.ts', 'src/own/friend/own-questions.ts', 'src/own/notes-file.ts',
    'src/own/put-aside.ts', 'src/own/start-page.ts', 'src/own/take.ts', 'src/own/tell.ts', 'src/own/walk.ts',
    'src/own/at-work.ts', 'src/own/change-places.ts', 'src/own/keep-small.ts', 'src/own/old-indexes.ts', 'src/own/tidy-say.ts', // the index itself, in .arra: no file of a note
  ],
  'what leaves the machine: src/own/stays.ts asks for each note whose it is, before it goes into the file': ['src/own/pack.ts'],
};
const known = Object.values(NEED_NOT).flat();
const textOf = (file: string) => { try { return readFileSync(join(ROOT, file), 'utf8'); } catch { return ''; } };
/** Without comments, so a word in a sentence neither asks nor touches. */
const codeOf = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const touching = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\n'))]
  .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && TOUCHES.test(codeOf(textOf(file))));

test('a file that writes files or lists a folder asks whose a note is, or says why not', () => {
  expect(touching.filter((file) => !ASKS.test(codeOf(textOf(file))) && !known.includes(file))).toEqual([]);
});

test('the list holds each file once, and none that touches no file any more', () => {
  expect(known.filter((file, i) => known.indexOf(file) !== i || !touching.includes(file))).toEqual([]);
});

test('the check sees the ways to write and to walk', () => {
  for (const line of ['fs.writeFileSync(a, b)', 'await writeFile(a)', 'Bun.write(a, b)', 'fs.renameSync(a, b)', 'fs.cpSync(a, b)', 'for (const f of walkFiles(d, d))', "new Glob('*.md')", 'readdirSync(d)']) expect([line, TOUCHES.test(line)]).toEqual([line, true]);
  expect(TOUCHES.test(codeOf('// writeFileSync(a) in a comment\n/* readdirSync(b) */ fs.readFileSync(a)'))).toBe(false);
});

test('shell scripts that copy a ψ ask for the list of private spaces', () => {
  const shell = execFileSync('git', ['ls-files', 'scripts/*.sh'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((file) => /\b(?:rsync|cp|mv) [^\n]*ψ/.test(textOf(file)));
  expect(shell).toEqual(['scripts/vault-rsync.sh']);
  expect(textOf(shell[0]!)).toContain('ORACLE_PRIVATE_SPACES');
});
