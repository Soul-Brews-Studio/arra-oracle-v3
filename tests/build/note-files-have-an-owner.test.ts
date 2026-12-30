/**
 * A note file in a shared folder is read by every space. So a file that writes to disk, or walks folders, is on a list
 * here with the reason why it is safe; one that handles note files must use the shared rule (src/vault/space-files.ts:
 * `noteFolder` to write, and `signed`, so that the file itself says whose it is; `hiddenFiles` to list, or the index runs' scope,
 * src/indexer/vault-scope.ts).
 * src/vault, src/arra, src/huginn, src/cli and scripts/ are not covered by this list.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(import.meta.dir, '../../src');
const ELSEWHERE = ['vault/', 'arra/', 'huginn/', 'cli/', 'plugins/', 'vector/'];
const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((file) => file.endsWith('.ts') && !ELSEWHERE.some((dir) => file.startsWith(dir))).sort();
const code = (file: string) => fs.readFileSync(path.join(src, file), 'utf-8').split('\n').filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line)).join('\n');

const WRITE = /\b(?:writeFileSync|writeFile|copyFileSync|copyFile|renameSync|cpSync|appendFileSync|createWriteStream|linkSync|openSync)\(|\bBun\.write\(/;
const WALK = /\b(?:readdirSync|readdir|opendirSync|getAllMarkdownFiles|walkFiles|walkMarkdownFiles|scanSync)\(/;

/** `rule`: a name the file must use. `why`: it handles no note file of its own choice. */
type Entry = { rule: RegExp } | { why: string };
const IN_ITS_FOLDER = /\bnoteFolder\([\s\S]*\bsigned\(/;
const WRITERS: Record<string, Entry> = {
  'server/handlers.ts': { rule: IN_ITS_FOLDER }, 'tools/handoff.ts': { rule: IN_ITS_FOLDER },
  'tools/learn-identity.ts': { rule: IN_ITS_FOLDER }, 'trace/learning-files.ts': { rule: IN_ITS_FOLDER },
  'knowledge/handoff.ts': { rule: /NoteFolder[\s\S]*\bsigned\(/ }, 'routes/learn/safety.ts': { rule: /\bsigned\(/ },
  'tiers/store.ts': { rule: /spaceRoot\(/ },
  'tiers/move.ts': { why: 'rewrites the tier line of a note found by its row, in place' },
  'tiers/resolve-all.ts': { why: 'the same, for every note of the caller' },
  'indexer/note-head.ts': { why: 'opens a file to read its head, writes none' },
  'server/readable-path.ts': { why: 'opens the place it judged to read it, without following a link, writes none' },
  'indexer/private-since.ts': { why: 'one line with a time beside the folders of the spaces, no note' },
};
for (const file of ['auth/passkey-store.ts', 'catalog/index-cache.ts', 'catalog/index-config.ts', 'catalog/install-fs.ts', 'catalog/install.ts', 'content-types/api.ts',
  'db/map3d-disk.ts', 'indexer/backup-ledger.ts', 'indexer/backup.ts', 'menu/custom-store.ts', 'process-manager/pid.ts', 'routes/plugins/manifest-state.ts',
  'routes/settings/tools-apply.ts', 'routes/vector/config-api-utils.ts', 'server/start-lock.ts', 'util/state-file.ts']) WRITERS[file] = { why: 'state of the server, a plugin or a database copy, never in ψ' };
// an arra of your own (docs/OWN-ARRA.md): one space, one person
const ASKS_FOR_EACH_NOTE = /\bwhyItStays\(/; // src/own/stays.ts, looked at below
Object.assign(WRITERS, {
  'own/pack.ts': { rule: ASKS_FOR_EACH_NOTE }, 'own/notes-file.ts': { why: 'the one file of a pack, as own/pack.ts fills it' },
} satisfies Record<string, Entry>);
for (const file of ['own/again.ts', 'own/arrived.ts', 'own/forget.ts', 'own/friend/own-questions.ts', 'own/put-aside.ts', 'own/take.ts', 'own/tell.ts']) WRITERS[file] = { why: 'below the own folder of an arra that has one space' };
for (const file of ['own/change-places.ts', 'own/old-indexes.ts', 'own/tidy-say.ts']) WRITERS[file] = { why: 'the index of an own arra and those of before: no file of a note' };
WRITERS['own/friend/made-up-arra.ts'] = { why: 'made-up notes of made-up lives, in a temporary folder that goes when the measuring is done' };

const WALKERS: Record<string, Entry> = {
  'tools/inbox.ts': { rule: /hiddenFiles\(/ }, 'routes/indexer/scan.ts': { rule: /hiddenPlaces\(/ }, 'verify/handler.ts': { rule: /hiddenPaths\(/ },
  'indexer/mine.ts': { rule: /vaultScope\(/ }, 'indexer/vault-scan.ts': { rule: /vaultScope\(/ }, 'indexer/collectors.ts': { rule: /runScope\(/ },
  'indexer/collect-inbox.ts': { rule: /runScope\(/ }, 'indexer/collect-own-area.ts': { rule: /runScope\(/ }, 'indexer/collect-vault-extras.ts': { rule: /runScope\(/ },
  'indexer/walk-markdown.ts': { rule: /vaultScope\(/ }, 'indexer/left-for.ts': { rule: /whoseFile\(/ },
  'knowledge/inbox.ts': { why: 'lists the folder routes/knowledge/inbox.ts names, which filters' },
  'verify/files.ts': { why: 'the walk of verify/handler.ts, which filters' },
  'indexer/scan.ts': { why: 'counts for routes/indexer/scan.ts, which filters' },
  'indexer/discovery.ts': { why: 'finds ψ folders, reads no note' },
  'indexer/private-since.ts': { why: 'asks whether one note file is older than a time: opens none, and says no name' },
  'indexer/project-pages.ts': { why: 'says where the pages of one name lie, to the list of closed notes only: opens none' },
};
for (const file of ['catalog/installed.ts', 'content-types/api.ts', 'content-types/registry.ts', 'db/map3d-disk.ts', 'menu/index.ts', 'middleware/space-dir.ts',
  'routes/plugins/manifest-state.ts', 'routes/plugins/model.ts']) WALKERS[file] = { why: 'folders of plugins, types, menus, caches or spaces, no note file' };
Object.assign(WALKERS, {
  'own/walk.ts': { rule: /assertPrivateSpacesKnown\(/ }, 'own/pack.ts': { rule: ASKS_FOR_EACH_NOTE },
  'own/private-ground.ts': { why: 'names of the spaces in a ψ, to keep off their ground: opens no note' },
} satisfies Record<string, Entry>);
WALKERS['own/start-page.ts'] = { why: 'names of the folders in the home, for the first page; their notes are counted by own/walk.ts' };
for (const file of ['own/again.ts', 'own/tell.ts']) WALKERS[file] = { why: 'below the own folder of an arra that has one space' };
for (const file of ['own/at-work.ts', 'own/keep-small.ts', 'own/old-indexes.ts']) WALKERS[file] = { why: 'what lies in .arra beside the index: no file of a note' };

test('what own/pack.ts asks for each note knows whose the file is', () => {
  expect(code('own/stays.ts')).toMatch(/closedToReader\(whoseFile\([\s\S]*export function whyItStays\([\s\S]*isOfAnotherSpace\(/);
});

for (const [what, calls, list] of [['writes a file', WRITE, WRITERS], ['walks a folder', WALK, WALKERS]] as const) {
  test(`every source file that ${what} is listed, and one that handles notes uses the shared rule`, () => {
    expect(files.filter((file) => calls.test(code(file)))).toEqual(Object.keys(list).sort());
    for (const [file, entry] of Object.entries(list)) if ('rule' in entry) expect({ file, uses: entry.rule.test(code(file)) }).toEqual({ file, uses: true });
  });
}
