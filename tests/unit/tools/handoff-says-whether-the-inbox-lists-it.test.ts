// The writer of a hand-off says how the next session gets to it. The inbox shows the pages of its own folder; reached through a link below ψ it is not that folder, and then the
// writer says so and names the page that tells how it is laid out.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot, toolContext } from '@tests/_support/note-writers-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleHandoff } from '@/tools/handoff.ts';
import { handleInbox } from '@/tools/inbox.ts';

const write = async (slug: string) => JSON.parse((await runWithTenant(undefined, () => handleHandoff(toolContext(), { content: `the words of ${slug}`, slug } as never))).content[0]!.text) as { success: boolean; file: string; message: string };
const listed = async (slug: string) => (await runWithTenant(undefined, () => handleInbox(toolContext(), { limit: 100 } as never))).content[0]!.text.includes(slug);

test('a folder of its own: the inbox lists the hand-off, and the answer says so, also for the first one', async () => {
  for (const slug of ['harebell', 'fernbank']) expect([slug, (await write(slug)).message, await listed(slug)]).toEqual([slug, 'Handoff written. Next session can read it with oracle_inbox().', true]);
});

test('reached through a link below ψ: the page is written, the inbox does not list it, and the answer says that', async () => {
  fs.renameSync(path.join(repoRoot, 'ψ/inbox'), path.join(repoRoot, 'ψ/post')); fs.symlinkSync('post', path.join(repoRoot, 'ψ/inbox'));
  const said = await write('quillwort');
  expect([said.success, said.message, await listed('quillwort')]).toEqual([true, 'Handoff written. oracle_inbox() does not list it: a folder on the way to the inbox, below the ψ, is a link (docs/DOCKER-OPERATE.md).', false]);
  expect(fs.readFileSync(path.join(repoRoot, said.file), 'utf-8')).toContain('the words of quillwort');
});
