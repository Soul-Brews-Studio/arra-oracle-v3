// A command that is done lets the program end: the timer that guards a slow handler must not keep it open (it did, so every
// `arra learn`, `list` and `read` took five seconds).
import { expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const INVOKE = resolve(import.meta.dir, '../../../cli/src/plugin/invoke.ts');

test.each([
  ['a handler that answers', "export default () => ({ ok: true, output: 'done' });"],
  ['a handler that throws', "export default () => { throw new Error('done'); };"],
])('%s: the program ends long before the time limit', async (_what, handler) => {
  const dir = tempDir('arra-invoke-ends-'), entryPath = join(dir, 'index.ts');
  await Bun.write(entryPath, handler);
  await Bun.write(join(dir, 'run.ts'), `
    import { invokePlugin } from ${JSON.stringify(INVOKE)};
    const result = await invokePlugin({ manifest: { name: 'demo', version: '1.0.0', entry: './index.ts', sdk: '^0.0.1' }, dir: ${JSON.stringify(dir)}, entryPath: ${JSON.stringify(entryPath)} }, { source: 'cli', args: [] });
    console.log(result.output ?? result.error);`);
  const child = Bun.spawn([process.execPath, join(dir, 'run.ts')], { env: { PATH: process.env.PATH, HOME: dir, ARRA_PLUGIN_TIMEOUT_MS: '600000' }, stdout: 'pipe', stderr: 'pipe' });
  const ended = await Promise.race([child.exited, Bun.sleep(15_000).then(() => 'still open')]);
  child.kill();
  expect(await new Response(child.stdout).text()).toContain('done');
  expect(ended).toBe(0);
}, 30_000);
