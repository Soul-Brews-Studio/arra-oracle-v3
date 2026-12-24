// An older build wrote a private space's hand-offs into the shared folder. Their names say when, by the clock of the server (src/knowledge/handoff.ts), and
// nothing says whose they are. After the update a program writes the same bytes again (an editor, a checkout, a sync tool), and the file has a new time:
// that opens none. The hand-offs the default space writes from now on are its own.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, plan, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { ownerlessFiles } from '@/cli/notes/ownerless.ts';
import { closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { writeHandoffFile } from '@/knowledge/handoff.ts';

const { sqlite } = dbMod, HOUR = 3_600_000, MINUTE = 60_000, UPDATE = Date.parse('2026-12-10T09:30:20.000Z'), SINCE = 'ψ/tenants/.private-since', WORD = 'quillmark', ZONE = process.env.TZ;
const setTime = (file: string, at: number) => fs.utimesSync(path.join(repoRoot, file), new Date(at), new Date(at));
/** A hand-off as the tool writes it at that time, touched a moment ago; its name from the root. */
const handoff = (at: number, words = WORD) => path.relative(repoRoot, writeHandoffFile(path.join(repoRoot, 'ψ/inbox/handoff'), `# ${words}\n\nthe ${words} hand-off, long enough to be a note\n`, 'plan', new Date(at)));
const shut = (files: string[]) => { refreshClosed(sqlite, repoRoot); const closed = closedFiles(sqlite, files, 'default'); return files.map((file) => closed.has(file)); };
beforeEach(() => {
  clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  dbMod.setSetting('private_handoffs_before', String(UPDATE));
  write(SINCE, `${new Date(UPDATE).toISOString()}\n`); setTime(SINCE, UPDATE);
  write('ψ/memory/learnings/2026-12-01_other.md', '# Other\n\na note of the default space, long enough to be one\n');
});
afterEach(() => { if (ZONE === undefined) delete process.env.TZ; else process.env.TZ = ZONE; });

const ZONES: Array<[string, number]> = [['Asia/Bangkok', 7], ['UTC', 0], ['America/New_York', -5], ['Pacific/Kiritimati', 14]];
for (const [zone, ahead] of ZONES) test(`a server in ${zone}: every hand-off from before the update stays closed, however new its file is`, async () => {
  process.env.TZ = zone;
  expect(new Date('2026-12-10T12:00:00Z').getHours()).toBe((12 + ahead) % 24);
  const before = [2 * MINUTE, HOUR, 5 * HOUR, 6.5 * HOUR, 11 * HOUR, 13 * HOUR, 30 * HOUR].map((ago) => handoff(UPDATE - ago));
  expect(shut(before)).toEqual(before.map(() => true));
  for (const who of ['default', undefined, '*', 'cedar']) for (const [reader, read] of Object.entries(READERS)) for (const file of before) expect([who, reader, file, (await read(who, file)).includes(WORD)]).toEqual([who, reader, file, false]);
  for (const space of [undefined, 'cedar']) await reindex(space);
  expect(sqlite.query("SELECT id FROM oracle_documents WHERE source_file LIKE 'ψ/inbox/%'").all()).toEqual([]);
  expect(plan().handoffs.length).toBe(before.length);

  // What the default space writes afterwards is open; on a clock behind UTC not in the first hours, where the name could be one of before.
  const later = [2 * MINUTE, HOUR, 5.5 * HOUR, 20 * HOUR].map((after) => ({ after, file: handoff(UPDATE + after, 'harbour') }));
  expect(shut(later.map(({ file }) => file))).toEqual(later.map(({ after }) => after + ahead * HOUR <= 0));
  // And there a file's own time can close: a clock further ahead than this one may have written it before. None is further ahead than 14 hours.
  for (const { file } of later) setTime(file, UPDATE - MINUTE);
  expect(shut(later.map(({ file }) => file)).slice(0, 2)).toEqual([ahead < 14, ahead < 14]);
});

test('a finding of a trace that no trace names has only a day in its name: the whole day of the update stays closed, the days after it do not', () => {
  const finding = (day: string) => { const file = `ψ/memory/learnings/${day}_trace-x.md`; write(file, `# Finding\n\nthe ${WORD} finding, long enough to be a note\n`); return file; };
  for (const zone of ['Asia/Bangkok', 'UTC']) {
    process.env.TZ = zone;
    expect([zone, shut(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-13'].map(finding))]).toEqual([zone, [true, true, true, false, false]]);
  }
});

test('a name without a date, or with one there is not, says nothing: closed, however new the file is, until it has a name with a later date', () => {
  const names = ['ψ/inbox/handoff/kelp-plan.md', 'ψ/inbox/handoff/2026-13-45_10-00_x.md', 'ψ/inbox/handoff/2026-12-22_25-70_x.md', 'ψ/memory/learnings/kelp_trace-1.md'];
  for (const [zone] of ZONES) {
    process.env.TZ = zone;
    for (const file of names) write(file, `# Kelp\n\nthe ${WORD} plan, long enough to be a note\n`);
    expect([zone, shut(names)]).toEqual([zone, names.map(() => true)]);
    const { handoffs, lostTraces } = plan();
    expect([zone, handoffs.length, lostTraces]).toEqual([zone, 3, [names[3]!]]);
  }
  const dated = 'ψ/inbox/handoff/2026-12-22_10-00_kelp-plan.md';
  fs.renameSync(path.join(repoRoot, names[0]!), path.join(repoRoot, dated));
  expect(shut([dated])).toEqual([false]);
});

test('the way out the docs give: a name with a date two days ahead opens a hand-off and a finding, right after the update too, with the old time the file keeps', () => {
  const old = { handoff: 'ψ/inbox/handoff/2026-10-01_10-00_kelp.md', trace: 'ψ/memory/learnings/2026-10-01_trace-kelp.md' };
  for (const zone of [...ZONES.map(([name]) => name), 'Pacific/Honolulu']) for (let hour = 0; hour < 24; hour += 1) {
    process.env.TZ = zone;
    const at = Date.parse('2026-12-10T00:59:59.000Z') + hour * HOUR, day = new Date(at), closed = () => ownerlessFiles(sqlite, { root: repoRoot, traces: new Map() }, { at, dated: true }).map(({ kind }) => kind).sort();
    for (const file of Object.values(old)) { write(file, `the ${WORD} file\n`); setTime(file, Date.parse('2026-10-01T10:00:00Z')); }
    expect([zone, hour, closed()]).toEqual([zone, hour, ['handoff', 'trace']]);
    day.setDate(day.getDate() + 2);
    const ahead = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-'), named = Object.values(old).map((file) => path.join(repoRoot, file.replace('2026-10-01', ahead)));
    for (const [i, file] of Object.values(old).entries()) fs.renameSync(path.join(repoRoot, file), named[i]!);
    expect([zone, hour, closed()]).toEqual([zone, hour, []]);
    for (const file of named) fs.unlinkSync(file);
  }
});

test('a finding this build writes for the default space on the day of the update is open: its trace names it. When the traces are lost that day is closed', async () => {
  for (const zone of ['Asia/Bangkok', 'UTC', 'America/New_York']) {
    process.env.TZ = zone; clear();
    const at = Date.now() - MINUTE;
    dbMod.setSetting('private_handoffs_before', String(at)); write(SINCE, `${new Date(at).toISOString()}\n`); setTime(SINCE, at);
    const { file } = await WRITERS['a trace learning']!('default', `${WORD} of ${zone}, a finding that is long enough to be a note`);
    expect([zone, shut([file]), (await READERS['GET /api/file']!('default', file)).includes(WORD)]).toEqual([zone, [false], true]);
    await reindex();
    expect([zone, (sqlite.query('SELECT count(*) AS n FROM oracle_documents WHERE source_file = ?').get(file) as { n: number }).n > 0]).toEqual([zone, true]);
    sqlite.exec('DELETE FROM trace_log'); // a database built again from the files has none
    expect([zone, shut([file]), plan().lostTraces]).toEqual([zone, [true], [file]]);
  }
});

test('in the very minute of the update the file\'s time decides, and in a copied folder nothing opens what may be from before', () => {
  process.env.TZ = 'Asia/Bangkok';
  const [same, next] = [handoff(UPDATE), handoff(UPDATE + 5 * HOUR)];
  expect(shut([same, next])).toEqual([false, false]);
  setTime(same, UPDATE - 5_000);
  expect(shut([same, next])).toEqual([true, false]);
  setTime(SINCE, Date.now()); // a copy: every file has a new time, this one too
  expect(shut([same, next])).toEqual([true, true]);
});
