/** What an agent is shown of a text with a key in it: every word but the key, also when the key was cut in two. All keys here are made up. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { filesShownAs, NO_KEY, NO_KEY_NAME, placeShown, withoutKeys } from '@/own/keys.ts';
import { slugifyTitle } from '@/util/slug.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const repeat = (letters: string, n: number) => letters.repeat(n);
// Put together here so that no scanner takes this file for a leak.
const plain = {
  age: `AGE-SECRET-KEY-1${repeat('QP2Z', 14)}`, amazon: `AKIA${repeat('A1B2', 4)}`, google: `AIza${repeat('abcde', 7)}`, github: `ghp_${repeat('a1', 18)}`,
  'github, the new kind': `github_pat_${repeat('a1', 15)}`, gitlab: `glpat-${repeat('a1', 10)}`, anthropic: `sk-ant-${repeat('a1', 20)}`,
  stripe: `sk_live_${repeat('a1', 12)}`, slack: `xoxb-${repeat('12', 10)}`, telegram: `123456789:${repeat('Ab-1_', 7)}`,
  discord: `M${repeat('ab', 12)}.${repeat('a1', 3)}.${repeat('a1', 14)}`, digitalocean: `dop_v1_${repeat('0f', 32)}`, tailscale: `tskey-auth-${repeat('a1', 10)}`,
  facebook: `EAA${repeat('Ab1', 20)}`, 'a signed token': `eyJ${repeat('a1', 10)}.eyJ${repeat('b2', 10)}.${repeat('c3', 10)}`,
};
const lines = Array.from({ length: 24 }, (_, n) => repeat(String.fromCharCode(65 + n), 64)).join('\n');
const block = `-----BEGIN RSA ${'PRIVATE'} KEY-----\n${lines}\nQUJD\n-----END RSA ${'PRIVATE'} KEY-----`;
const long = repeat('a1', 10);

describe('only the key goes', () => {
  for (const [name, key] of Object.entries({ ...plain, 'a private key': block })) {
    test(name, () => expect(withoutKeys(`For the boat:\n${key}\nTon has the other.`)).toBe(`For the boat:\n${NO_KEY}\nTon has the other.`));
    test(`${name}, within a sentence`, () => expect(withoutKeys(`It is ${key}, since May`)).toBe(`It is ${NO_KEY}, since May`));
  }
  const named: Array<[string, string]> = [
    ['API_KEY=1234567890 # of the shop', `API_KEY=${NO_KEY} # of the shop`], [`password: ${long}`, `password: ${NO_KEY}`],
    [`password: ${long}!x$y, and the door`, `password: ${NO_KEY} and the door`], [`"api_key": "${long}", "name": "Ton"`, `"api_key": "${NO_KEY}", "name": "Ton"`],
    [`{"access_token":"${long}","city":"Trat"}`, `{"access_token":"${NO_KEY}","city":"Trat"}`], [`api_key: \`${long}\` in the shell`, `api_key: \`${NO_KEY}\` in the shell`],
    [`Authorization: Bearer ${long}${long}`, `Authorization: Bearer ${NO_KEY}`], [`token=${long}แล้วบอกต้น`, `token=${NO_KEY}แล้วบอกต้น`],
    [`api_key="", token="${long}"`, `api_key="", token="${NO_KEY}"`], [`{"api_key":"x-y-z-123 45","n":1}`, `{"api_key":"${NO_KEY}","n":1}`],
  ];
  for (const [text, shown] of named) test(shown, () => expect(withoutKeys(text)).toBe(shown));
  test('two in one text', () => expect(withoutKeys(`${plain.amazon} and ${plain.github}.`)).toBe(`${NO_KEY} and ${NO_KEY}.`));
  test('a private key without its end', () => {
    expect(withoutKeys(`${block.slice(0, 700)}\n\nThe boat leaves at five.`)).toBe(`${NO_KEY}\n\nThe boat leaves at five.`);
  });
});

test('words about keys stay as they are', () => {
  for (const text of ['The spare key hangs behind the ladder.', `The wifi password: ${'sunny'}-day-42`, 'api key: ถามต้นก่อนนะครับ', '']) expect(withoutKeys(text)).toBe(text);
});

test('a key that was cut in two, or in many, is shown in none of the parts', () => {
  for (const key of [...Object.values(plain), block, `password: ${long}`]) {
    const text = `The boat. ${key} The ladder.`, value = key.replace('password: ', '');
    for (let size = 7; size < text.length; size = Math.ceil(size * 1.4)) {
      const parts = Array.from({ length: Math.ceil(text.length / size) }, (_, n) => [n * size, Math.min(text.length, (n + 1) * size)] as const);
      const begin = text.indexOf(value), end = begin + value.length;
      for (const [a, b] of parts) {
        const kept = text.slice(a, Math.max(a, Math.min(b, begin))), rest = text.slice(Math.min(b, Math.max(a, end)), b), within = a < end && b > begin;
        expect(withoutKeys(text.slice(a, b), text.slice(0, a), text.slice(b))).toBe(kept + (within ? NO_KEY : '') + rest);
      }
    }
  }
});

describe('the name of a file', () => {
  const dir = tempDir('agent-text-');
  const told = (text: string, n = '') => { const file = path.join(dir, `2026-12-30_${slugifyTitle(text, 50)}${n}.md`); fs.writeFileSync(file, `${text}\n`); return file; };
  test('is made of the first words of what was told, and shows no key of them', () => {
    for (const text of [`password: ${long}`, `The boat has ${plain.github}`, `token = ${repeat('Zz9', 9)}`, plain.anthropic]) {
      const file = told(text), shown = placeShown(file);
      expect(shown).toContain(NO_KEY_NAME);
      expect(shown.toLowerCase()).not.toMatch(/a1a1a1|zz9zz9/);
      expect(filesShownAs(shown)).toEqual([file]);
    }
  });
  test('stays what it is without one', () => {
    const file = told('The spare key is with Auntie Muai.');
    expect(placeShown(file)).toBe(file);
    expect(filesShownAs(file)).toEqual([]);
  });
  test('two that differ only by their key are both meant', () => {
    told(`password: ${repeat('b2', 10)}`);
    expect(filesShownAs(path.join(dir, `2026-12-30_password-${NO_KEY_NAME}.md`))).toHaveLength(2);
  });
});
