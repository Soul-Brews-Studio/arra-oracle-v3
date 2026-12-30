// said_by, posted_by, said_at and room (#3432) reach the frontmatter and the row, and oracle_read shows them.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { ctx, parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { handleRead } from '@/tools/read.ts';

afterAll(restoreEnv);
const who = { said_by: 'ann', posted_by: 'codex@m5', said_at: '2026-12-22', room: 'garden' };

test('the four fields are stored and shown', async () => {
  const answer = parse(await remember({ text: 'the quokka smiles', ...who }));
  const file = fs.readFileSync(answer.file, 'utf-8');
  for (const line of [/^said_by: ann$/m, /^posted_by: codex@m5$/m, /^said_at: 2026-12-22$/m, /^room: garden$/m]) expect(file).toMatch(line);
  expect(row(answer.id)).toMatchObject({ said_by: 'ann', posted_by: 'codex@m5', said_at: '2026-12-22', room: 'garden' });
  const read = parse(await handleRead(ctx, { id: answer.id }));
  expect(read.content).toContain('said_by: ann');
  expect(read.content).toContain('room: garden');
  expect(answer.note).toBeUndefined();
});
