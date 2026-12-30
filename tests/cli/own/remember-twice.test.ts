/** The same words told again are not kept twice, unless something else was told about it in between. Two windows that tell something at once lose nothing. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { notesIn } from '@tests/_support/own-index.ts';

const here = ownArra('twice'), told = () => fs.readdirSync(path.join(here.root, 'told'));

describe('told twice', () => {
  test('the same words: I have that already, and where', async () => {
    await here.arra(['remember', 'The spare key is with Muai.']);
    const [file] = told(), { code, out } = await here.arra(['remember', 'the  spare key is with Muai.']);
    expect(out).toBe(`I have that already: ~/arra/told/${file}\n`);
    expect(code).toBe(0);
    expect(told()).toEqual([file!]);
  });

  test('other words that begin alike are another note', async () => {
    expect((await here.arra(['remember', 'The spare key is with MUAI.'])).out).toStartWith('Kept.\n'); // capitals can be a password
    expect(told()).toHaveLength(2);
  });

  test('the key went to Ton and came back: that is news, and the last word counts', async () => {
    await here.arra(['remember', 'The spare key is with Ton.']);
    expect((await here.arra(['remember', 'The spare key is with Muai.'])).out).toStartWith('Kept.\n');
    expect((await here.arra(['who', 'has', 'the', 'spare', 'key'])).out).toStartWith('The spare key is with Muai.');
  });

  test('five windows at once: every one is kept, and all are found afterwards', async () => {
    const at = ownArra('at-once');
    await at.arra(['remember', 'The well is nine metres deep.']);
    const gate = 'The gate opens to the left.', things = ['The boat is green.', 'The bees live behind the barn.', 'The rooster is called Somsak.', gate, gate];
    const said = await Promise.all(things.map((one) => at.arra(['remember', one])));
    expect(said.map((one) => one.code)).toEqual([0, 0, 0, 0, 0]);
    expect(said.filter((one) => one.out.startsWith('Kept.\n'))).toHaveLength(4);
    expect(said.filter((one) => one.out.startsWith('I have that already: '))).toHaveLength(1);
    expect((await at.arra([])).out).toContain('5 here in ~/arra');
    expect(notesIn(at)).toHaveLength(5);
  }, 60_000);
});
