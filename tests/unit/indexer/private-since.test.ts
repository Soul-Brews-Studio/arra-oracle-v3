/**
 * Since when the private spaces have had folders of their own: in the database, and beside the notes in ψ/tenants/.private-since, so that a
 * database built again from the files does not take every hand-off of the default space for an old one that nobody can place
 * (src/indexer/private-since.ts). It opens files, so only the server writes it, and in doubt it counts for nothing.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, exists, plan, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, privateList, run } from '@tests/_support/rebuild-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { closedFiles, findClosed, refreshClosed, storeClosed } from '@/indexer/closed-notes.ts';
import { keepPrivateSince, privateSince } from '@/indexer/private-since.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, FILE = 'ψ/tenants/.private-since', KEY = 'private_handoffs_before', HOUR = 3_600_000, DAY = 24 * HOUR;
const line = (at: number) => `${new Date(at).toISOString()}\n`, inDatabase = () => Number(dbMod.getSetting(KEY));
const list = () => refreshClosed(sqlite, repoRoot);
/** The file as the server left it, or as a copy or a clone has it: with a new time. */
const put = (at: number, copied = false) => { write(FILE, line(at)); if (!copied) fs.utimesSync(path.join(repoRoot, FILE), new Date(at), new Date(at)); };
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterEach(() => privateList('quokka'));

test('a server that has the time and no such file writes it at its start, and one that has neither makes both', async () => {
  const at = Date.now() - 3 * DAY;
  dbMod.setSetting(KEY, String(at));
  await countPrivateNotes(); // what the server calls once it listens
  expect(read(FILE)).toBe(line(at));
  clear();
  write('ψ/memory/learnings/a.md', 'words\n');
  await countPrivateNotes();
  expect(read(FILE)).toBe(line(inDatabase()));
  expect(Date.now() - inDatabase()).toBeLessThan(5_000);
});

test('the file is lost and the server writes it anew: it is as old as its line, so what was written two hours after that time stays open; not in a copied folder, where every file is newer', () => {
  const since = Date.now() - 5 * DAY, at = new Date(since + 2 * HOUR), before = new Date(since - DAY), page = 'ψ/memory/learnings/2026-01-05_a.md', two = (n: number) => String(n).padStart(2, '0');
  const later = `ψ/inbox/handoff/${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}_${two(at.getHours())}-${two(at.getMinutes())}_x.md`; // by the clock of the server
  for (const copied of [false, true]) {
    clear(); dbMod.setSetting(KEY, String(since));
    write(page, 'a page from before\n'); write(later, 'a pebble\n');
    if (!copied) fs.utimesSync(path.join(repoRoot, page), before, before);
    list(); // this one writes the file, the next one reads it
    expect(read(FILE)).toBe(line(since));
    list();
    expect({ copied, since: privateSince(sqlite, repoRoot), closed: closedFiles(sqlite, [later], 'default').has(later) }).toEqual({ copied, since: { at: since, dated: !copied }, closed: copied });
  }
});

test('without a private space there is neither the time nor the file nor the folder, and a file that is there changes nothing', async () => {
  privateList();
  write('ψ/memory/learnings/2026-12-01_a.md', '# A\n\na pebble for everybody, long enough to be a note\n'); write('ψ/inbox/handoff/2026-01-05_10-30_old.md', 'an old pebble\n');
  const look = async () => { emptyDatabase(); await countPrivateNotes(); list(); storeClosed(sqlite, findClosed(sqlite, repoRoot), undefined, repoRoot); const said = (await run()).filter((words) => !/\d+ ?ms|took|Backup|backup/i.test(words)); return { said, rows: sqlite.query('SELECT id, tenant_id, source_file FROM oracle_documents ORDER BY id').all(), time: dbMod.getSetting(KEY), folder: exists('ψ/tenants') }; };
  const without = await look();
  expect([without.rows.length, without.time, without.folder]).toEqual([2, null, false]);
  for (const text of [line(Date.now() - 30 * DAY), line(Date.now() + DAY), 'no time\n']) {
    write(FILE, text);
    expect(await look()).toEqual({ ...without, folder: true });
    expect(read(FILE)).toBe(text);
  }
});

test('a new database takes the time from the file; one that holds anything older does not, for there the file came from somewhere else', () => {
  const at = Date.now() - 3 * DAY;
  put(at); list();
  expect([inDatabase(), privateSince(sqlite, repoRoot)]).toEqual([at, { at, dated: true }]);
  for (const older of [() => seed({ id: 'learning_old', sourceFile: 'ψ/memory/learnings/old.md', createdBy: 'oracle_learn' }),
    () => dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'default', query: 'q', createdAt: at - DAY, updatedAt: at - DAY }).run()]) {
    clear(); put(at); older();
    expect(privateSince(sqlite, repoRoot)).toBeNull();
    list();
    expect(Date.now() - inDatabase()).toBeLessThan(5_000);
    expect([read(FILE), privateSince(sqlite, repoRoot)]).toEqual([line(at), { at: inDatabase(), dated: false }]);
  }
});

test('where there are no notes nothing is made', () => {
  const root = tempDir('no-notes-');
  keepPrivateSince(sqlite, root);
  expect([fs.readdirSync(root), Date.now() - inDatabase() < 5_000]).toEqual([[], true]);
});

test('both have a time and not the same: the later one counts, whichever has it, and the run says so', async () => {
  const early = Date.now() - 5 * DAY, late = Date.now() - 2 * DAY;
  for (const [base, file] of [[early, late], [late, early]] as const) {
    clear(); dbMod.setSetting(KEY, String(base)); put(file);
    expect(privateSince(sqlite, repoRoot)!.at).toBe(late);
    const said = (await run()).join('\n');
    expect(said).toContain(`${FILE} says ${new Date(file).toISOString()} and the database ${new Date(base).toISOString()}: the later one counts`);
    expect([read(FILE), inDatabase()]).toEqual([line(file), base]);
  }
});

const WRONG: Record<string, () => void> = {
  'no time in it': () => write(FILE, 'since the summer\n'), 'nothing in it': () => write(FILE, ''), 'more than the line': () => write(FILE, `${line(Date.now() - 9 * DAY)}and more\n`),
  'another spelling of a time': () => write(FILE, '2026-01-01\n'), 'a time that lies ahead': () => write(FILE, line(Date.now() + HOUR)),
  'a folder': () => { fs.mkdirSync(path.join(repoRoot, FILE), { recursive: true }); },
  'a link': () => { write('ψ/tenants/elsewhere', line(Date.now() - 9 * DAY)); fs.symlinkSync(path.join(repoRoot, 'ψ/tenants/elsewhere'), path.join(repoRoot, FILE)); },
  'not to be read': () => { put(Date.now() - 9 * DAY); fs.chmodSync(path.join(repoRoot, FILE), 0); },
};
for (const [what, make] of Object.entries(WRONG)) test(`${what}: it counts as none, what names no space is closed and counted, and nobody writes over it`, async () => {
  const OLD = 'ψ/inbox/handoff/2026-01-05_10-30_old.md', at = path.join(repoRoot, FILE);
  write(OLD, 'the mossgate from before\n'); make();
  const { ino, size, mode } = fs.lstatSync(at);
  expect(privateSince(sqlite, repoRoot)).toBeNull();
  list();
  expect(closedFiles(sqlite, [OLD], 'default')).toEqual(new Set([OLD])); // from the first list on, before anybody has a time
  const said = (await run()).join('\n');
  expect(closedFiles(sqlite, [OLD], 'default')).toEqual(new Set([OLD]));
  expect(plan().handoffs).toEqual([path.join(repoRoot, OLD)]);
  expect(said).toMatch(/\b1 hand-off\(s\).*name no space/);
  expect(said).toContain(`${FILE} counts as none`);
  expect(fs.lstatSync(at)).toMatchObject({ ino, size, mode });
  if (what === 'not to be read') fs.chmodSync(at, 0o600);
});

/** Hours before or after the time, by the name of the file; the file itself is always new. */
const NAMES: Array<[string, number, 'minute' | 'day', boolean, boolean]> = [ // name, hours, precision, closed where the files kept their times, closed in a copy
  ['a hand-off of the week before', -7 * 24, 'minute', true, true], ['a hand-off of 13 hours before', -13, 'minute', true, true],
  ['a hand-off of 2 hours before', -2, 'minute', true, true], ['a hand-off of 2 hours later', 2, 'minute', false, true],
  ['a hand-off of 15 hours later', 15, 'minute', false, false], ['a finding of 3 days before', -72, 'day', true, true],
  ['a finding of the same day', 0, 'day', true, true], ['a finding of 2 days later', 48, 'day', false, false],
];
for (const [what, hours, precision, kept, copied] of NAMES) test(`${what}: ${kept ? 'closed' : 'the time of the file decides'}, in a copy ${copied ? 'closed' : 'open'}`, async () => {
  const since = Date.now() - 5 * DAY, iso = new Date(since + hours * HOUR).toISOString();
  const file = precision === 'minute' ? `ψ/inbox/handoff/${iso.slice(0, 10)}_${iso.slice(11, 13)}-${iso.slice(14, 16)}_x.md` : `ψ/memory/learnings/${iso.slice(0, 10)}_trace-x.md`;
  const closed = () => { list(); return closedFiles(sqlite, [file], 'default').has(file); };
  put(since); write(file, 'a pebble\n');
  expect(closed()).toBe(kept);
  if (!kept && hours < 15) { fs.utimesSync(path.join(repoRoot, file), new Date(since - HOUR), new Date(since - HOUR)); expect(closed()).toBe(true); }
  clear(); await Bun.sleep(5); // a reader knows a new list by its time
  put(since, true); write(file, 'a pebble\n');
  expect(closed()).toBe(copied);
});
