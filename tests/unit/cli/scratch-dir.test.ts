// The folder a dry run copies the database into (src/cli/scratch-dir.ts), in a program that is stopped. A signal that comes while the program works without a
// pause waits for its next `await`. When the folder is given back before that, the signal still counts: who presses Ctrl-C while a backup is read wants nothing moved.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { scratchDir } from '@/cli/scratch-dir.ts';

const HELPER = path.resolve(import.meta.dir, '../../../src/cli/scratch-dir.ts'), box = tempDir('scratch-dir-');
/** A program that says when it is ready, and gets the signal then. `busy`: it works without a pause until the signal was sent. */
async function stopped(name: string, body: string, signal: NodeJS.Signals) {
  const tmp = path.join(box, name), script = path.join(box, `${name}.ts`), sent = path.join(box, `${name}.sent`);
  fs.mkdirSync(tmp);
  fs.writeFileSync(script, `import fs from 'node:fs';\nimport { scratchDir } from ${JSON.stringify(HELPER)};\nconst busy = () => { while (!fs.existsSync(${JSON.stringify(sent)})); };\nconst ready = () => process.stdout.write('ready');\n${body}\nprocess.exit(0);\n`);
  const child = Bun.spawn([process.execPath, script], { env: { ...process.env, TMPDIR: tmp }, stdout: 'pipe', stderr: 'inherit' });
  await child.stdout.getReader().read();
  child.kill(signal);
  fs.writeFileSync(sent, '');
  await child.exited;
  return { code: child.exitCode, left: fs.readdirSync(tmp).filter((dir) => dir.startsWith('copy-')) };
}

test('stopped while it waits, with two folders: both are gone', async () => {
  const body = `const one = scratchDir('copy-'), two = scratchDir('copy-'); await Bun.write(one.dir + '/a.db', 'words'); ready(); await Bun.sleep(20_000); two.away();`;
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const) expect(await stopped(signal, body, signal)).toEqual({ code, left: [] });
}, 30_000);

test('stopped while it works without a pause, and the folder is given back in that work: the program ends at its next pause and does not go on', async () => {
  const body = `const one = scratchDir('copy-'); ready(); busy(); one.away(); await import('node:zlib'); await Bun.sleep(300);`;
  expect(await stopped('busy', body, 'SIGINT')).toEqual({ code: 130, left: [] });
}, 30_000);

test('nothing listens any more when the last folder is given back', async () => {
  const listeners = () => ['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => process.listenerCount(signal)), before = listeners();
  const one = scratchDir('copy-'), two = scratchDir('copy-');
  one.away(); await Bun.sleep(5);
  expect(listeners()).toEqual(before.map((n) => n + 1));
  two.away(); await Bun.sleep(5);
  expect([listeners(), fs.existsSync(one.dir), fs.existsSync(two.dir)]).toEqual([before, false, false]);
});
