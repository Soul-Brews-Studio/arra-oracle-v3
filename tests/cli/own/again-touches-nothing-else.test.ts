/** Remembering, forgetting and starting over write in `~/arra` and nowhere else: the rest of a made-up home is the same afterwards, to the byte. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { goBack, toType } from '@tests/_support/own-index.ts';

const own = ownArra('nothing-else'), temp = path.join(own.home, 'temp');
const env = { TMPDIR: temp, BUN_RUNTIME_TRANSPILER_CACHE_PATH: '0' }; // else bun itself keeps what it made of the source files in the home
/** Every file outside `~/arra`, with what is in it and when it changed. */
function outside(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of fs.readdirSync(own.home, { recursive: true }) as string[]) {
    if (/^(?:arra(?:\/|$)|temp$|\.refused$)/.test(name)) continue; // `.refused` is the kit's
    const at = path.join(own.home, name), { mtimeMs, mode } = fs.lstatSync(at);
    out[name] = `${mode} ${mtimeMs} ${fs.lstatSync(at).isFile() ? Bun.hash(fs.readFileSync(at)) : ''}`;
  }
  return out;
}

test('nothing outside ~/arra is written, changed or taken away', async () => {
  fs.mkdirSync(temp);
  own.put('notes/key.md', 'The spare key is with Muai.\n');
  own.put('notes/pump.md', 'The pump needs oil each May.\n');
  own.put('letters/to-mum.txt', 'Dear mum.\n');
  await own.arra(['notes'], { env });
  const before = outside();
  await own.arra(['remember', 'The gate code is 4711.'], { env });
  await own.type(toType((await own.arra(['forget', 'that'], { env })).out), { env });
  await own.type(toType((await own.arra(['forget', 'notes'], { env })).out), { env });
  for (let n = 0; n < 2; n++) expect((await own.arra(['again'], { env })).code).toBe(0);
  expect((await goBack(own, env)).code).toBe(0);
  expect((await own.arra(['what', 'is', 'the', 'gate', 'code'], { env })).out).toContain('4711');
  expect(outside()).toEqual(before);
  expect(fs.readdirSync(temp)).toEqual([]);
});
