// The transcripts of a machine hold the work of its private spaces: while there is one, a capture goes into a private space the
// owner names, or nowhere.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { exists, repoRoot, root, row, rowCount, write } from '@tests/_support/note-writers-kit.ts';
import { found, runWithTenant } from '@tests/_support/space-notes-kit.ts';

const { captureSession } = await import('@/huginn/capture.ts');
const { sweepHuginn } = await import('@/huginn/sweep.ts');
const sessions = path.join(root, 'sessions');
fs.mkdirSync(sessions);
const transcriptPath = path.join(sessions, 'one.jsonl');
fs.writeFileSync(transcriptPath, `${JSON.stringify({ message: { role: 'assistant', content: 'Decision: the hushferry leaves src/ferry.ts at dawn, made-up words fill the line.' } })}\n`);
const script = (file: string, env: Record<string, string>, ...args: string[]) => {
  const done = Bun.spawnSync([process.execPath, `scripts/${file}`, ...args], { cwd: path.resolve(import.meta.dir, '../../..'), stdin: new Blob(['{}']),
    env: { HOME: process.env.HOME!, PATH: '/usr/bin:/bin', NODE_ENV: 'test', ARRA_TEST_PRELOAD: process.env.ARRA_TEST_PRELOAD!, ORACLE_INDEXER_ENQUEUE: '1', ORACLE_DATA_DIR: process.env.ORACLE_DATA_DIR!, ORACLE_DB_PATH: process.env.ORACLE_DB_PATH!, ORACLE_REPO_ROOT: repoRoot, ORACLE_PRIVATE_SPACES: 'relic', ...env } });
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
};
const sweepArgs = ['--sessions-dir', sessions, '--repo-root', repoRoot, '--json'];

test('in the default space and in an open one nothing is read or stored', async () => {
  for (const space of [undefined, 'cedar']) {
    const before = rowCount();
    expect(await runWithTenant(space, () => captureSession({ transcriptPath, cwd: root }))).toMatchObject({ skipped: 'private-spaces', moments: [] });
    const summary = await runWithTenant(space, () => sweepHuginn({ sessionDirs: [sessions], repoRoot, statePath: path.join(root, `s-${space}.json`) }));
    expect(summary).toMatchObject({ scanned: 0, learned: 0, sessionsRefused: true });
    expect(rowCount()).toBe(before);
  }
});

test('the scripts say what is missing and store nothing', () => {
  const before = rowCount();
  for (const [file, env, args] of [['huginn-sweep.ts', {}, sweepArgs], ['huginn-sweep.ts', {}, [...sweepArgs, '--space', 'cedar']], ['huginn-capture-hook.ts', { ARRA_HUGINN_CAPTURE: '1' }, [transcriptPath]]] as const) {
    expect(script(file, env, ...args)).toMatchObject({ code: 1, out: expect.stringContaining('name the private space') });
  }
  expect(rowCount()).toBe(before);
});

test('a named private space keeps the capture in its own folder, and the sweep takes no shared note into it', () => {
  write('ψ/memory/learnings/2026-12-01_open.md', '# Open\n\nan open pier\n');
  expect(script('huginn-sweep.ts', {}, ...sweepArgs, '--space', 'relic')).toMatchObject({ code: 0 });
  const [id] = found('hushferry', 'relic');
  expect(row(id!)!.source_file).toStartWith('ψ/tenants/relic/');
  expect(exists(row(id!)!.source_file)).toBe(true);
  expect([found('hushferry', 'default'), found('pier', 'relic')]).toEqual([[], []]);
});
