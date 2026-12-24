/** The real tool switch (config file and env) over a tier-made tool (#3432). Import before anything that loads config. */
import fs from 'node:fs';
import path from 'node:path';
import { ctx, mcpSession, root } from './tier-tool-kit.ts';

const repo = path.join(root, 'repo');
export const resetSwitch = () => fs.rmSync(path.join(repo, 'arra.config.json'), { force: true });
// A repo-level file, so every read and write of the switch stays inside this test's temp root.
export const freshSwitch = () => fs.writeFileSync(path.join(repo, 'arra.config.json'), '{"disabled_tools":[]}\n');
export const switchFile = () => JSON.parse(fs.readFileSync(path.join(repo, 'arra.config.json'), 'utf-8')) as { disabled_tools?: string[] };

/** Is oracle_remember listed, and does a call run? Judged by the switches as they are now. */
export async function remembers(): Promise<{ listed: boolean; refused: boolean }> {
  const { loadToolGroupConfig } = await import('@/config/tool-groups.ts');
  const session = await mcpSession({ toolGroups: loadToolGroupConfig(ctx.repoRoot) });
  const listed = (await session.names()).includes('oracle_remember');
  const answer = (await session.call('oracle_remember', { text: 'x', said_by: 'ann' })).content[0].text as string;
  await session.close();
  return { listed, refused: answer.includes('disabled by tool group') };
}

export const OFF = { listed: false, refused: true };
export const ON = { listed: true, refused: false };
