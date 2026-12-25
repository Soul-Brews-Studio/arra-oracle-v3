// oracle_remember (#3432): the note is on tier memory in the file and on the row; the answer is oracle_learn's plus the tier.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('text is saved in the memory tier, in the frontmatter and on the row', async () => {
  const said = await remember({ text: 'the wombat prefers tea over coffee', concepts: ['tea'], said_by: 'ann', source: 'chat', project: 'acme/notes' });
  const answer = parse(said);
  expect(said.isError).toBeUndefined();
  expect(answer).toMatchObject({ success: true, tier: 'memory', embedding: 'enqueued' });
  expect(fs.readFileSync(answer.file, 'utf-8')).toMatch(/^tier: memory$/m);
  expect(row(answer.id)).toMatchObject({ tier: 'memory', type: 'learning', project: 'github.com/acme/notes' });
});
