/**
 * Measuring must not change what is measured: a question counts as use, and use moves a note up. After `arra friend` the person's own arra is what it was
 * before: every row of every table, the settings, the vectors and every other file of the home. The made-up lives leave nothing behind, stopped or not.
 */
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { LIFE_NAMES, questionsOf } from '@/own/friend/lives.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('friend-changes-nothing', { embedder: embedder.url });
afterAll(() => { embedder.held = false; embedder.stop(); });
const own = path.join(here.root, '.arra'), temp = path.dirname(here.put('temp/.keep', ''));
/** Every row of the index, table by table. */
function rows(): Record<string, string[]> {
  const db = new Database(path.join(own, 'oracle.db'), { readonly: true });
  try {
    const tables = db.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{ name: string }>;
    return Object.fromEntries(tables.map(({ name }) => [name, db.query(`SELECT * FROM "${name}"`).values().map((row) => JSON.stringify(row)).sort()]));
  } finally { db.close(); }
}
/** Not compared here: the index, whose rows are, the person's own questions, the list of the kit, and what bun keeps of the program it runs. */
const NOT_HERE = /oracle\.db|friend\.jsonl$|^\.refused$|^Library\/Caches\/bun\//;
const hash = (file: string) => Bun.hash(fs.readFileSync(file)).toString();
/** Every other file of the home with its content, and every folder. */
const files = () => Object.fromEntries(fs.readdirSync(here.home, { recursive: true, encoding: 'utf8' }).sort().filter((name) => !NOT_HERE.test(name))
  .map((name) => [name, fs.statSync(path.join(here.home, name)).isFile() ? hash(path.join(here.home, name)) : 'a folder']));

test('arra friend leaves the own arra as it was, and nothing beside it', async () => {
  here.put('notes/2026-03-02.md', 'แม่แพ้กุ้งกับปู\n');
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
  const questions = here.put('arra/.arra/friend.jsonl', '{"q": "where is the spare key", "note": "~/notes/2026-03-05.md"}\n');
  await Bun.sleep(2_000); // a file that was written within 2 s before a look is read once more by the next one, whatever command that is
  expect((await here.arra(['where', 'is', 'the', 'spare', 'key'])).out).toContain('The spare key is with Auntie Muai.');
  const before = { rows: rows(), files: files() }, given = embedder.given.length;
  expect(before.rows.oracle_documents).toHaveLength(2);
  expect(before.rows.document_access!.length + before.rows.search_log!.length).toBeGreaterThan(0); // a question of the person is counted

  const { code, out } = await here.arra(['friend'], { env: { TMPDIR: temp } });
  expect(out).toContain('I search by words and by meaning (embeddinggemma:made-up, on this machine).');
  expect(out).toMatch(/your own notes +2 of 2 found/); // they were asked for, which is what could leave a trace, and so was this question
  expect(out).toContain('Your own 1 question: 1 right.');
  expect(code).toBe(0);
  expect(embedder.given.length - given).toBeGreaterThan(LIFE_NAMES.flatMap(questionsOf).length); // the lives were asked with the embedder that this arra uses
  expect({ rows: rows(), files: files() }).toEqual(before);
  expect(fs.readFileSync(questions, 'utf8').split('\n')).toHaveLength(3); // the one file that grows: by the result of this day
}, 120_000);

/** A program of the measure that writes once more when it is told to end, as one may that is in the middle of it. */
const ONCE_MORE = `if (process.argv[1].endsWith('/friend/live.ts')) process.on('SIGTERM', () => {
  require('node:fs').mkdirSync(process.env.HOME + '/once/more', { recursive: true });
  process.exit(143);
});`;

test('stopped with Ctrl-C at the prompt it leaves nothing either, none of its programs goes on, and the prompt is still there', async () => {
  const program = path.resolve(import.meta.dir, '../../../src/own/friend/live.ts');
  const all = () => Bun.spawnSync(['ps', '-axwwo', 'pid=,ppid=,command=']).stdout.toString().split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((one) => !!one).map(([, pid, parent, command]) => ({ pid: pid!, parent: parent!, command: command! }));
  /** Those that this test started: another one, run at the same time, measures with the same program. */
  const ours = () => {
    const now = all(), parentOf = new Map(now.map((one) => [one.pid, one.parent]));
    const isOurs = (pid?: string): boolean => !!pid && (pid === String(process.pid) || isOurs(parentOf.get(pid)));
    return now.filter((one) => one.command.includes(` ${program} `) && isOurs(one.pid));
  };
  const isThere = (one: { pid: string; command: string }) => all().some(({ pid, command }) => pid === one.pid && command === one.command);
  let atWork: ReturnType<typeof ours> = [], after: typeof atWork = [];
  const { code } = await here.atTerminal([], [
    ['> ', async () => { embedder.held = true; return 'friend\r'; }],
    ['made-up lives told and asked', async () => { while (!embedder.waiting) await Bun.sleep(5); atWork = ours(); return '\x03'; }],
    ['Stopped. Your notes are untouched.', async () => { after = atWork.filter(isThere); return ''; }], ['> ', '\r'],
  ], { env: { TMPDIR: temp }, preload: here.put('once-more.ts', ONCE_MORE) });
  expect([atWork.length > 0, after, code]).toEqual([true, [], 0]);
  await Bun.sleep(1_500); // a program that went on would have made its folder again by now
  expect(fs.readdirSync(temp).filter((name) => name.startsWith('arra-friend-'))).toEqual([]);
}, 60_000);
