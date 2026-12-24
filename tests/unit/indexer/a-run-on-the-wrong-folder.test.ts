/**
 * `bun run index` in a shell that does not say where the notes are takes the folder it stands in. One without notes is a mistake: the run said "complete"
 * and wrote the present time into the new database as the time since when private spaces have had their own folders. The right run after it then kept
 * every hand-off of the time before closed to its writer (src/indexer/private-since.ts).
 */
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const REPO = path.resolve(import.meta.dir, '../../..'), DAY = 86_400_000, since = new Date(Date.now() - 3 * DAY);
const HANDOFF = `ψ/inbox/handoff/${new Date(Date.now() - DAY).toISOString().slice(0, 10)}_10-30_a-plan.md`, SINCE = 'ψ/tenants/.private-since';
let box = '', data = '', wrong = '', right = '';
const put = (root: string, file: string, text: string, at?: Date) => { const to = path.join(root, file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); if (at) fs.utimesSync(to, at, at); };
beforeEach(() => {
  box = tempDir('wrong-folder-'); [data, wrong, right] = ['data', 'code', 'notes'].map((name) => path.join(box, name)) as [string, string, string];
  for (const dir of [data, wrong]) fs.mkdirSync(dir);
  put(right, HANDOFF, '# A plan\n\nthe pebble plan, long enough to be a note of its own\n'); put(right, SINCE, `${since.toISOString()}\n`, since);
});
/** A run started in a shell that says with ORACLE_REPO_ROOT where the notes are. */
function run(root: string, ...given: Array<string | Record<string, string>>) {
  const args = given.filter((one) => typeof one === 'string'), { cwd = REPO, ...env } = Object.assign({}, ...given.filter((one) => typeof one !== 'string')) as Record<string, string>;
  const child = Bun.spawnSync([process.execPath, path.join(REPO, 'src/indexer/cli.ts'), ...args], {
    cwd, env: { ...process.env, HOME: box, ORACLE_DATA_DIR: data, ORACLE_DB_PATH: path.join(data, 'oracle.db'), ORACLE_REPO_ROOT: root, ORACLE_TENANT_ID: '', ORACLE_PRIVATE_SPACES: 'quokka', ORACLE_EMBEDDER: 'none', ...env },
  });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
}
const time = () => { const db = new Database(path.join(data, 'oracle.db'), { readonly: true }); try { return (db.query("SELECT value FROM settings WHERE key = 'private_handoffs_before'").get() as { value: string } | null)?.value ?? null; } finally { db.close(); } };

for (const [what, make] of [['no ψ', () => {}], ['a ψ without a note', () => fs.mkdirSync(path.join(wrong, 'ψ/memory/learnings'), { recursive: true })]] as const) for (const args of [[], ['--append']]) {
  test(`a folder with ${what}${args.map((arg) => `, ${arg}`).join('')}: refused, it says which folder and what to set, and writes no time; the right run after it finds everything open`, () => {
    make();
    const before = fs.readdirSync(wrong, { recursive: true }), first = run(wrong, ...args);
    expect([first.code, first.text]).toEqual([1, expect.stringContaining('Refusing to index')]);
    expect(first.text).toContain(wrong);
    expect(first.text).toContain('ORACLE_REPO_ROOT');
    expect(first.text).not.toContain('Indexing complete!');
    expect([time(), fs.readdirSync(wrong, { recursive: true })]).toEqual([null, before]);
    const second = run(right);
    expect([second.code, second.text]).toEqual([0, expect.stringContaining('Indexing complete!')]);
    expect(second.text).not.toMatch(/name no space|the later one counts/);
    expect(time()).toBe(String(since.getTime()));
  }, 30_000);
}

test('no list yet, and the run was told another folder than the notes of its process, or stands in one: refused, it names both and makes no list and no time; not once there is a list, and not without a private space', () => {
  put(data, HANDOFF, '# A plan\n\nthe plan of the data folder, long enough to be a note of its own\n'); put(right, 'ψ/memory/learnings/2026-12-01_a.md', '# A\n\na page about pebbles, long enough to be a note\n');
  const without = { ORACLE_REPO_ROOT: '' };
  for (const { code, text } of [run('', without, '--repo-root', right), run('', without, { cwd: right })]) {
    expect([code, text]).toEqual([1, expect.stringContaining(`the notes of this process are in ${data}. Set ORACLE_REPO_ROOT`)]);
    expect(time()).toBeNull();
  }
  expect(run('', without, '--repo-root', right).text).toContain(`This run would read ${right},`);
  const open = run('', without, '--repo-root', right, { ORACLE_PRIVATE_SPACES: '' }); // nothing is ever closed there
  expect([open.code, open.text]).toEqual([0, expect.stringContaining('Indexing complete!')]);
  expect(run(right).code).toBe(0);
  expect(time()).toBe(String(since.getTime()));
  expect(run('', without, '--repo-root', wrong, '--append').text).toContain('no note was found below'); // it goes on to read, and stops for that reason
}, 30_000);

test('a folder in which only another space has notes is the right one, for the default space and for one that has none yet', () => {
  put(wrong, 'ψ/tenants/quokka/memory/learnings/2026-12-01_a.md', '---\narra_space: quokka\narra_private: true\n---\n\nthe mossgate, long enough to be a note of its own\n');
  const { code, text } = run(wrong);
  expect([code, text]).toEqual([0, expect.stringContaining('In no index yet: quokka 1.')]);
  for (const root of [right, wrong]) expect(run(root, '--append', { ORACLE_TENANT_ID: 'numbat' })).toMatchObject({ code: 0, text: expect.stringContaining('Indexing complete!') });
}, 30_000);
