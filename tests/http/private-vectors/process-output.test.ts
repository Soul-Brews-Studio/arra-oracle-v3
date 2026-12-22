// What a whole process prints while a private store is made, written, searched and pruned (#3436): LanceDB's own code writes to
// stderr past `console`, so this looks at the process, not at console.
import { expect, test } from 'bun:test';
import path from 'node:path';

test('no note id, note text, question or folder of the space is printed', async () => {
  const program = `
    const { ask, learn, local, meaning, todo, stored } = await import('@tests/_support/private-live-kit.ts');
    const { remove } = await import('@tests/_support/private-live-notes.ts');
    const id = await learn('relic', 'A quokka note about amber');
    await ask('relic', 'PUT', '/api/learn/' + id, { pattern: 'A wombat note about birds' });
    const found = (await meaning('relic', 'numbat birds')).length;
    await remove('relic', [id]);
    await ask('relic', 'GET', '/api/tiers');
    local.answer = (input) => new Response(input[0], { status: 500 });
    await learn('relic', 'A dingo note about cloud');
    process.stdout.write('RESULT ' + JSON.stringify([found, (await stored('relic')).length, todo().length]) + '\\n');
    process.exit(0);`;
  const child = Bun.spawn(['bun', '-e', program], { cwd: path.join(import.meta.dir, '../../..'), stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  const printed = `${out}${err}`;
  expect(printed).toContain('RESULT [1,0,1]');
  expect(printed).toContain('stopped until the next call');
  const lines = printed.split('\n').filter((line) => /private-vectors|quokka|wombat|numbat|dingo|learning_20/.test(line));
  expect(lines).toEqual([]);
});
