// A checkout of a private space's project below the notes root: its files are not read or named for anybody else, before
// any row or trace says whose they are.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot, write } from '@tests/_support/note-writers-kit.ts';
import '@tests/_support/space-notes-kit.ts';
import { READERS, as, call } from '@tests/_support/space-files-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { verifyKnowledgeBase } from '@/verify/handler.ts';

const PROJECT = 'github.com/relic/notes';
const FILES = ['ψ/memory/learnings/2026-12-02_secret-plan.md', 'ψ/inbox/handoff/2026-12-01_10-00_secret-merger.md'];
for (const file of FILES) {
  write(`${PROJECT}/${file}`, 'secretword in a private project');
  fs.mkdirSync(path.dirname(path.join(process.env.GHQ_ROOT!, PROJECT, file)), { recursive: true });
  fs.writeFileSync(path.join(process.env.GHQ_ROOT!, PROJECT, file), 'secretword in a private project');
}
write('github.com/acme/open/ψ/memory/learnings/2026-12-02_open-plan.md', 'openword');

for (const who of [undefined, 'default', 'cedar']) test(`as ${who ?? 'no space'}: no text and no name of them`, async () => {
  for (const file of FILES) {
    for (const route of [`/api/file?project=${PROJECT}&path=${file}`, `/api/file?path=${PROJECT}/${file}`]) {
      expect(JSON.stringify((await call('GET', route, undefined, who ? headersOf(who) : {})).body)).not.toContain('secretword');
    }
    expect(await READERS['oracle_read by path']!(who, `${PROJECT}/${file}`)).not.toContain('secretword');
  }
  expect(await READERS['oracle_verify']!(who, '')).not.toContain('secret-');
});

test('the space itself reads them, and a project of nobody private is read and listed as before', async () => {
  expect(JSON.stringify((await call('GET', `/api/file?project=${PROJECT}&path=${FILES[0]}`, undefined, headersOf('relic'))).body)).toContain('secretword');
  expect(JSON.stringify((await call('GET', '/api/file?path=github.com/acme/open/ψ/memory/learnings/2026-12-02_open-plan.md', undefined, {})).body)).toContain('openword');
  expect((await as(undefined, () => verifyKnowledgeBase({ repoRoot }))).missing).toContain('github.com/acme/open/ψ/memory/learnings/2026-12-02_open-plan.md');
});
