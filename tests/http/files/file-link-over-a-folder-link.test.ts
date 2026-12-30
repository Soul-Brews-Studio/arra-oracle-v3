// A read by path judges where the file really is, and opens that very place. A link whose words go over a folder link and up again (`d/../name`) is one place for the
// guard and for the read: what lies there is judged, so a private space's note, the database and the server's own start file are not served through one, by nobody and
// by no caller from the network. Links come with a repo or a vault copy; no route makes one. All text is made up.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, write } from '@tests/_support/note-writers-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { call, READERS } from '@tests/_support/space-files-kit.ts';

const data = path.join(root, 'data'), ghq = process.env.GHQ_ROOT!, PROJECT = 'github.com/acme/quay';
const NOTE = write('ψ/tenants/relic/memory/learnings/2026-12-01_heron.md', '# Heron\n\nThe heronmark words belong to the private space and to nobody else.\n');
fs.mkdirSync(path.join(path.dirname(NOTE), 'older'), { recursive: true });
fs.mkdirSync(path.join(data, 'logs'), { recursive: true });
fs.writeFileSync(path.join(data, 'serve.sh'), 'export ORACLE_MCP_HTTP_TOKEN=made-up-master-token-9f2\n');
dbMod.sqlite.query('SELECT count(*) FROM sqlite_master').get();
const TARGETS: Record<string, { file: string; words: string }> = {
  'a note of a private space': { file: NOTE, words: 'heronmark' },
  'the database': { file: path.join(data, 'oracle.db'), words: 'SQLite format 3' },
  'the start file with the tokens': { file: path.join(data, 'serve.sh'), words: 'made-up-master-token-9f2' },
};
const PLACES: Record<string, { dir: string; ask: (rel: string) => string }> = {
  'the notes root': { dir: path.join(repoRoot, 'ψ/memory/learnings'), ask: (rel) => `/api/file?path=${encodeURIComponent(`ψ/memory/learnings/${rel}`)}` },
  'a project below the ghq root': { dir: path.join(ghq, PROJECT, 'ψ/memory/learnings'), ask: (rel) => `/api/file?project=${PROJECT}&path=${encodeURIComponent(`ψ/memory/learnings/${rel}`)}` },
};
const CALLERS: Record<string, Record<string, string>> = {
  nobody: {}, 'a caller from the tailnet': { 'x-arra-peer-ip': '100.101.102.103', 'tailscale-user-login': 'guest@example.com' }, 'a named space': headersOf('cedar'),
};

let made = 0;
/** Three things in a folder of their own: a folder link, a harmless page under the target's name, and the link that is asked for. Answers that link, from `dir`. */
function three(dir: string, target: string, how: 'up' | 'up and down again'): string {
  const name = path.basename(target), folder = path.dirname(target), id = `set-${made += 1}`, at = path.join(dir, id);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'harmless.md'), 'harmless words\n');
  if (how === 'up') {
    const beside = fs.readdirSync(folder, { withFileTypes: true }).find((entry) => entry.isDirectory())!.name;
    fs.symlinkSync(path.join(folder, beside), path.join(at, 'd'));
    fs.symlinkSync('harmless.md', path.join(at, name));
    fs.symlinkSync(`d/../${name}`, path.join(at, 'reads-x.md'));
  } else {
    fs.symlinkSync(folder, path.join(at, 'd'));
    fs.mkdirSync(path.join(at, path.basename(folder)));
    fs.symlinkSync('../harmless.md', path.join(at, path.basename(folder), name));
    fs.symlinkSync(`d/../${path.basename(folder)}/${name}`, path.join(at, 'reads-x.md'));
  }
  expect(fs.readFileSync(path.join(at, 'reads-x.md'), 'latin1')).toContain(TARGETS[Object.keys(TARGETS).find((key) => TARGETS[key]!.file === target)!]!.words); // the link is made right
  return `${id}/reads-x.md`;
}

for (const [where, place] of Object.entries(PLACES)) for (const [what, target] of Object.entries(TARGETS)) for (const how of ['up', 'up and down again'] as const) {
  test(`${where}: ${what} behind a link that goes ${how} over a folder link is served to nobody`, async () => {
    const rel = three(place.dir, target.file, how), got: string[] = [];
    for (const [who, headers] of Object.entries(CALLERS)) {
      const res = await call('GET', place.ask(rel), undefined, headers), said = typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
      if (![400, 404].includes(res.status) || said.includes(target.words)) got.push(`${who}: ${res.status}${said.includes(target.words) ? ', with its words' : ''}`);
    }
    expect(got).toEqual([]);
  });
}

test('the other readers by path give nothing of it either', async () => {
  const got: string[] = [];
  for (const [what, target] of Object.entries(TARGETS)) {
    const file = `ψ/memory/learnings/${three(PLACES['the notes root']!.dir, target.file, 'up')}`;
    for (const who of [undefined, 'cedar']) {
      for (const door of ['oracle_read by path', 'GET /api/file'] as const) if ((await READERS[door]!(who, file)).includes(target.words)) got.push(`${door}, ${who ?? 'nobody'}: ${what}`);
      const read = await call('GET', `/api/read?file=${encodeURIComponent(file)}`, undefined, who ? headersOf(who) : {});
      if (JSON.stringify(read.body).includes(target.words)) got.push(`GET /api/read, ${who ?? 'nobody'}: ${what}`);
    }
  }
  expect(got).toEqual([]);
});

test('a page, and a link that stays in its folder, are served as before', async () => {
  write('ψ/memory/learnings/2026-12-01_plain.md', 'plain words of everybody\n');
  fs.symlinkSync('2026-12-01_plain.md', path.join(repoRoot, 'ψ/memory/learnings/2026-12-01_alias.md'));
  for (const name of ['2026-12-01_plain.md', '2026-12-01_alias.md']) {
    expect([name, await call('GET', `/api/file?path=${encodeURIComponent(`ψ/memory/learnings/${name}`)}`)]).toEqual([name, { status: 200, body: 'plain words of everybody\n' }]);
  }
});
