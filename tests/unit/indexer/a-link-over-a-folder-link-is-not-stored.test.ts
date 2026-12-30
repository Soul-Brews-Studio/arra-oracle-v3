// An index run and the ingest of a vault copy read the pages of a folder, links among them, and ask of each where it really is: a page of a private space is that
// space's, and what lies outside the folder is not read. A link whose words go over a folder link and up again (`d/../name`) is asked the same way: the text behind
// it is the text of the place the kernel opens, so that place is the one that is judged. A repo or a vault copy brings such links; no route makes one.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { getIngestJob, startIngest } from '@/indexer/vault-ingest.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), ONE = 'github.com/acme/one', OVER = 'ψ/memory/learnings/over';
const page = (word: string) => `# About ${word}\n\nThe ${word} stands at the harbour, and this line is long enough to be a note of its own.\n`;
const START = path.join(root, 'data/serve.sh');
let NOTE = '';
/** Rows that are not the private space's own and have the word. */
const rows = (word: string) => (sqlite.query("SELECT d.id FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH ? AND d.tenant_id <> 'relic'").all(word) as Array<{ id: string }>).map(({ id }) => id);

/** In `dir`: a harmless page, and for each target a folder link, a harmless page under its name and the link that a walk finds. */
function plant(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2026-12-01_wren.md'), page('wrenword'));
  for (const [n, target] of [NOTE, START].entries()) {
    const at = path.join(dir, `set-${n}`), folder = path.dirname(target), name = path.basename(target);
    fs.mkdirSync(path.join(at, path.basename(folder)), { recursive: true });
    fs.writeFileSync(path.join(at, 'harmless.md'), page('sparrowword'));
    fs.symlinkSync(folder, path.join(at, 'd'));
    fs.symlinkSync('../harmless.md', path.join(at, path.basename(folder), name));
    fs.symlinkSync(`d/../${path.basename(folder)}/${name}`, path.join(at, '2026-12-01_reads.md'));
  }
}

async function ingest(project: string): Promise<void> {
  const started = await startIngest({ projects: [project], space: 'default', roots: [ALL], tenant: undefined });
  if (!started.ok) throw new Error(started.error);
  for (let i = 0; i < 500 && getIngestJob(started.job.id)!.status === 'running'; i += 1) await Bun.sleep(10);
  expect(getIngestJob(started.job.id)!.results).toEqual([{ project, ok: true }]);
}

beforeEach(() => {
  clear(); fs.rmSync(ALL, { recursive: true, force: true }); fs.rmSync(path.join(repoRoot, OVER), { recursive: true, force: true });
  NOTE = write('ψ/tenants/relic/memory/learnings/2026-12-01_heron.md', page('heronmark'));
  fs.writeFileSync(START, 'export ORACLE_MCP_HTTP_TOKEN=ploverkey9f2 # a line long enough to be read as a note of its own, if a walk took it for a page\n');
});
afterAll(() => { fs.rmSync(ALL, { recursive: true, force: true }); fs.rmSync(path.join(repoRoot, OVER), { recursive: true, force: true }); fs.rmSync(START, { force: true }); });

const WALKS: Record<string, () => Promise<unknown>> = {
  'an index run of the notes root': async () => { plant(path.join(repoRoot, OVER)); await reindex(); },
  'the ingest of a vault copy': async () => { plant(path.join(ALL, ONE, OVER)); await ingest(ONE); },
};
for (const [walk, run] of Object.entries(WALKS)) test(`${walk}: the text behind such a link is stored for nobody, the pages beside it are`, async () => {
  await run();
  expect({ wren: rows('wrenword').length > 0, private: rows('heronmark'), start: rows('ploverkey9f2') }).toEqual({ wren: true, private: [], start: [] });
});
