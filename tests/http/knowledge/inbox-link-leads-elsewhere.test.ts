// The inbox shows the hand-off pages of its folder with their first words. A link in that folder is no page of it and is not opened, wherever it leads. So a link to a
// private space's note, to the server's start file or to its database shows nothing of them, whether the words of the link name the place plainly or go over a folder
// link and up again, on a server with a private space and on one without.
// Links come with a copy of a folder; no route makes one.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { dbMod, repoRoot, root, write } from '@tests/_support/note-writers-kit.ts';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS } from '@tests/_support/space-files-kit.ts';

const data = path.join(root, 'data'), inbox = path.join(repoRoot, 'ψ/inbox/handoff');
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
await reindex(); // a run says since when the private space has a folder of its own: a hand-off from before that time is closed to everybody
await Bun.sleep(20);
await WRITERS['oracle_handoff']!('default', 'wrenword hands over'); // a page of the folder itself, by the tool that writes them

let made = 0, back = () => {};
afterEach(() => { back(); back = () => {}; for (const name of fs.readdirSync(inbox)) if (fs.lstatSync(path.join(inbox, name)).isSymbolicLink()) fs.unlinkSync(path.join(inbox, name)); });
/** A link in the inbox to the target: by its plain place, or over a folder link with a harmless page under the target's name beside it. */
function linked(target: string, how: 'plainly' | 'over a folder link'): void {
  const name = `2026-12-01_10-${String(made += 1).padStart(2, '0')}_reads.md`;
  if (how === 'plainly') return fs.symlinkSync(target, path.join(inbox, name));
  const folder = path.dirname(target), beside = fs.readdirSync(folder, { withFileTypes: true }).find((entry) => entry.isDirectory())!.name, at = path.join(repoRoot, `ψ/inbox/set-${made}`);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'harmless.md'), 'harmless words\n');
  fs.symlinkSync(path.join(folder, beside), path.join(at, 'd'));
  fs.symlinkSync('harmless.md', path.join(at, path.basename(target)));
  fs.symlinkSync(`../set-${made}/d/../${path.basename(target)}`, path.join(inbox, name));
  expect(fs.statSync(path.join(inbox, name)).ino).toBe(fs.statSync(target).ino); // the link is made right
}

for (const server of ['a private space', 'no private space'] as const) for (const how of ['plainly', 'over a folder link'] as const) {
  test(`on a server with ${server}: a link in the inbox that names its place ${how} shows nothing of what it leads to`, async () => {
    if (server === 'no private space') back = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
    for (const target of Object.values(TARGETS)) linked(target.file, how);
    const got: string[] = [], own: string[] = [];
    for (const who of [undefined, 'cedar', '*']) for (const door of ['oracle_inbox', 'GET /api/inbox'] as const) {
      const said = await READERS[door]!(who, '');
      if (who === undefined && !said.includes('wrenword')) own.push(door);
      for (const [what, target] of Object.entries(TARGETS)) if (said.includes(target.words)) got.push(`${door}, ${who ?? 'nobody'}: ${what}`);
    }
    expect({ got, 'the page of the folder itself is not shown by': own }).toEqual({ got: [], 'the page of the folder itself is not shown by': [] });
  });
}
