/** Any words are kept as they were said, and a file of an ordinary name holds them. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('any-words');
const told = () => fs.readdirSync(path.join(here.root, 'told')).sort();

const SAID: Array<[what: string, words: string, name: string]> = [
  ['several lines', 'The recipe:\n  two eggs\n  a spoon of salt', 'the-recipe-two-eggs-a-spoon-of-salt'],
  ['quotes and signs', `He said "it's $HOME, \`no\` more" & left; <b>`, 'he-said-its-home-no-more-left-b'],
  ['a slash at the start', '/etc is where the old server has its settings', 'etc-is-where-the-old-server-has-its-settings'],
  ['a dash at the start', '--no, the gate opens to the left', 'no-the-gate-opens-to-the-left'],
  ['only signs that make no name', '🥚🥚 🧂', 'note'],
  ['Thai', 'ร้านตัดผมปิดทุกวันอังคาร', 'ร้านตัดผมปิดทุกวันอังคาร'],
];

describe('any words', () => {
  for (const [what, words, name] of SAID) {
    test(`${what}: kept as they were said`, async () => {
      const before = fs.existsSync(path.join(here.root, 'told')) ? told() : [];
      const { code, out } = await here.arra(['remember', words]);
      expect(out).toStartWith(before.length ? 'Kept.\n' : 'I live in ~/arra');
      expect(code).toBe(0);
      const [file, ...more] = told().filter((one) => !before.includes(one));
      expect(more).toEqual([]);
      expect(file!.normalize('NFC')).toMatch(new RegExp(`^\\d{4}-\\d\\d-\\d\\d_${name.normalize('NFC')}\\.md$`, 'u'));
      expect(fs.readFileSync(path.join(here.root, 'told', file!), 'utf8')).toBe(`${words}\n`);
    });
  }
});
