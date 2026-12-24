/**
 * A read by path opens the place the read rule judged, and no other. The rule gives the place back (`readablePlace`, src/server/readable-path.ts) and
 * `readJudged` takes nothing but such a place: its type says so, and `tsc` is in the gate. What a type does not see is a file that opens a file by itself. So:
 *
 * - under src/routes and src/tools (the doors), and in every file of src that takes a reader from the rule, no file names a way to open a file for its text,
 *   unless it stands here with the fixed file it reads;
 * - `readJudged` is given a name that the same file got from `readablePlace`, as it is: no cast at the call;
 * - no file of src asks the rule for a yes or no (`isReadablePath`): a yes beside a read of one's own is how the judged place and the read one come apart;
 * - the type of a judged place is made in one file, once.
 *
 * It reads the whole text of a file, comments and strings too: a sentence that names a read counts as one, and nothing hides one. It sees a file, not a
 * call, and it sees these folders: a helper elsewhere in src that reads for a door and takes no reader from the rule is not seen, and neither is a read
 * by another program (`cat`), a copy, or an import of a path.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..'), RULE = 'src/server/readable-path.ts';
const READS = /\b(?:readFile(?:Sync)?|createReadStream|openSync|readv?Sync)\b|\bBun\.file\b|\}\s*=\s*Bun\b|\bfs(?:\.promises)?\.open\b|\bfs\/promises\b/;
const TAKES_A_READER = /\b(?:readablePlace|readJudged|readOwnPage)\b/;

/** A file of the doors that reads by itself, and the fixed file it reads: no caller's path, and no page of a folder of notes. */
const OWN: Record<string, string> = {
  'src/routes/settings/tools-config.ts': 'the tools config of the server, at a path the server makes',
  'src/routes/settings/system.ts': 'the journal of the migrations that ship with the server',
  'src/routes/plugins/model.ts': 'plugin.json of an installed plugin, in the plugin folder',
  'src/routes/plugins/get-by-name.ts': 'the wasm an installed plugin names: the path it reads is the kernel\'s own realpath, checked to be inside the plugin (src/plugins/path-containment.ts)',
  'src/routes/plugins/ui-file.ts': 'a page file an installed plugin names: the kernel\'s own realpath says it is inside the plugin (src/plugins/path-containment.ts)',
  'src/tools/read-owner.ts': 'the words at the place its caller got from the rule, to ask whose they are: it gives no text back',
};

const textOf = (file: string) => { try { return readFileSync(join(ROOT, file), 'utf8'); } catch { return ''; } };
const src = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], { cwd: ROOT, encoding: 'utf8' }).split('\n'))].filter((file) => /\.[cm]?[jt]sx?$/.test(file) && textOf(file) !== '');
const held = src.filter((file) => file !== RULE && (/^src\/(?:routes|tools)\//.test(file) || TAKES_A_READER.test(textOf(file))));
const readers = held.filter((file) => READS.test(textOf(file)));
const takers = src.filter((file) => file !== RULE && /\breadJudged\b/.test(textOf(file)));

test('a door, and a file that takes a reader from the rule, opens no file for its text by itself', () => {
  expect(readers.filter((file) => !(file in OWN))).toEqual([]);
});

test('the list holds no file that reads nothing by itself any more, and every reason says what is read', () => {
  expect(Object.keys(OWN).filter((file) => !readers.includes(file))).toEqual([]);
  expect(Object.entries(OWN).filter(([, why]) => why.length < 20).map(([file]) => file)).toEqual([]);
});

test('every read by path goes through the rule: the doors that serve a note by its path take the place from it, and give it on as it is', () => {
  expect(takers).toEqual(['src/arra/vault.ts', 'src/routes/files/file.ts', 'src/tools/read.ts']);
  for (const file of takers) {
    const text = textOf(file).split('\n').filter((line) => !line.startsWith('import ')).join('\n'), fromTheRule = [...text.matchAll(/\bconst (\w+) = [^;\n]*\breadablePlace\(/g)].map((made) => made[1]);
    const given = [...text.matchAll(/\breadJudged\b(\([^)]*\))?/g)].map((call) => call[1] ?? 'not called');
    expect([file, fromTheRule.length > 0, given.filter((name) => !fromTheRule.some((made) => name === `(${made})`))]).toEqual([file, true, []]);
  }
});

test('no file of src asks the rule for a yes or no', () => {
  expect(src.filter((file) => file !== RULE && /\bisReadablePath\b/.test(textOf(file)))).toEqual([]);
});

test('the type of a judged place is made in one file, once, and the rule reads nothing by a path it did not judge', () => {
  expect(src.filter((file) => /\bJudgedPlace\b/.test(textOf(file)))).toEqual([RULE]); // nobody else names the type, so nobody else makes one
  const rule = textOf(RULE);
  expect(rule.match(/\bas JudgedPlace\b/g)).toHaveLength(1);
  expect([rule.match(/\bopenSync\(/g)?.length, rule.match(/\breadFileSync\(/g)?.length]).toEqual([1, 1]); // the one read, behind both readers
  expect(rule).toMatch(/openSync\(file, [^)]*O_NOFOLLOW[^;]*\);\s*try \{ return fs\.readFileSync\(fd,/); // it follows no link, and reads what it opened
});

test('the check sees the ways to read a file', () => {
  for (const line of ["fs.readFileSync(file, 'utf-8')", 'await readFile(file)', 'new Response(Bun.file(full))', 'fs.createReadStream(p)', "const fd = fs.openSync(abs, 'r')", 'fs.readSync(fd, buffer)', 'await fs.promises.open(p)',
    "import { readFileSync as take } from 'node:fs'", 'const { file } = Bun', "fs['readFileSync'](p)", 'files.map(fs.readFileSync)', 'fs.readFileSync?.(p)', "import { open } from 'node:fs/promises'", "const all = '/api/*'; fs.readFileSync(p); const more = '*/x'", '// fs.readFileSync(p) in a sentence']) {
    expect([line, READS.test(line)]).toEqual([line, true]);
  }
  for (const line of ['fs.existsSync(file)', 'fs.readdirSync(dir)', 'fs.statSync(file)', 'readJudged(place)', 'readOwnPage(file)', 'fs.realpathSync(dir)']) expect([line, READS.test(line)]).toEqual([line, false]);
});
