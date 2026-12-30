/**
 * Which spaces are private is in the environment only. A run at the end names the runs that are still to do, and somebody types that command in a shell that
 * has nothing set: without the list the run of a private space took everybody's notes for its own, and its rows closed them to their owner.
 */
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { quoted } from '@/cli/shell-line.ts';

const REPO = path.resolve(import.meta.dir, '../../..');
let box = '', data = '', root = '';
const put = (file: string, text: string) => { const to = path.join(root, file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); };
beforeEach(() => {
  box = tempDir("without-it's-list-"); data = path.join(box, 'data'); root = path.join(box, 'the notes'); fs.mkdirSync(data);
  for (const name of ['one', 'two', 'three']) put(`ψ/memory/learnings/2026-12-01_${name}.md`, `# ${name}\n\nthe pebble number ${name}, long enough to be a note\n`);
  put('ψ/tenants/quokka/memory/learnings/2026-12-01_a.md', '---\narra_space: quokka\narra_private: true\n---\n\nthe mossgate, long enough to be a note of its own\n');
});
/** A shell that has a home and a path, and what is given. */
function shell(command: string, env: Record<string, string> = {}) {
  const child = Bun.spawnSync(['/bin/sh', '-c', command], { cwd: REPO, env: { HOME: box, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, ...env } });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
}
const SERVER = () => ({ ORACLE_PRIVATE_SPACES: 'quokka', ORACLE_DATA_DIR: data, ORACLE_REPO_ROOT: root }), OWN = 'ψ/tenants/quokka/memory/learnings/2026-12-01_a.md';
const inDb = <T>(ask: (db: Database) => T): T => { const db = new Database(path.join(data, 'oracle.db')); try { return ask(db); } finally { db.close(); } };
const hers = () => inDb((db) => (db.query("SELECT DISTINCT source_file AS f FROM oracle_documents WHERE tenant_id = 'quokka' ORDER BY 1").all() as Array<{ f: string }>).map(({ f }) => f));

test('the command a run prints is whole: in a shell that has nothing set it does what is left, and nothing else', () => {
  const first = shell('bun run index', SERVER()), command = /Still to run: (.*)$/m.exec(first.text)?.[1] ?? '';
  expect([first.code, command]).toEqual([0, `ORACLE_PRIVATE_SPACES=quokka ORACLE_DATA_DIR=${quoted(data)} ORACLE_REPO_ROOT=${quoted(root)} ORACLE_TENANT_ID=quokka bun run index`]);
  const second = shell(command);
  expect([second.code, second.text]).toEqual([0, expect.not.stringContaining('Still to run')]);
  expect(hers()).toEqual([OWN]);
}, 40_000);

for (const [what, before] of [
  ['the server of this database wrote down that it has private spaces', () => { fs.renameSync(path.join(root, 'ψ/tenants'), path.join(box, 'away')); inDb((db) => db.query("INSERT INTO settings (key, value, updated_at) VALUES ('private_spaces_seen', '1:0123456789abcdef', 1)").run()); }],
  ['a new database, and a folder in ψ/tenants that a private space made', () => put('ψ/tenants/quokka/.gitignore', '*\n')],
] as const) test(`${what}: a run without the list is refused, and no row is made`, () => {
  expect(shell('bun run index', SERVER()).code).toBe(0);
  before();
  for (const space of ['quokka', '']) {
    const { code, text } = shell('bun run index', { ...SERVER(), ORACLE_PRIVATE_SPACES: undefined as never, ORACLE_TENANT_ID: space });
    expect([code, text]).toEqual([1, expect.stringMatching(/ORACLE_PRIVATE_SPACES (?:is not set|does not name it) here/)]);
  }
  expect(hers()).toEqual([]);
}, 40_000);
