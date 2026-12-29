/** Which notes do not go into a pack: those that say in their head that they are private, and those that seem to hold a key. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { whyItStays } from '@/own/stays.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const file = path.join(tempDir('what-stays-'), 'note.md');
fs.writeFileSync(file, 'x');
const head = (...lines: string[]) => `---\n${lines.join('\n')}\n---\nSome words.\n`, repeat = (letters: string, n: number) => letters.repeat(n);

describe('private, by the head', () => {
  const heads = [
    ['private: true'], ['Private: yes'], ['visibility: private'], ['tags: [diary, private]'], ['tags:', '  - private'], ['secret: true'], ['confidential: 1'],
    ['type: ส่วนตัว'], ['arra_space: keeper', 'arra_private: true'], ['"private": "true"'],
  ];
  for (const lines of heads) test(lines.join(' / '), () => expect(whyItStays(file, head(...lines))).toBe('private'));
  test('a head without an end', () => expect(whyItStays(file, '---\nprivate: true\nI forgot the line that ends it.')).toBe('private'));
});

describe('not private', () => {
  const others = [
    head('private: false'), head('private: no', 'title: x'), head('title: a boat'),
    'A private lesson costs 300 baht.\n', 'private: true\n', '# Private\n\nprivate: true\n',
  ];
  for (const text of others) test(JSON.stringify(text.slice(0, 40)), () => expect(whyItStays(file, text)).toBeNull());
});

describe('a key', () => {
  const keys = { // made up, and put together here so that no scanner takes this file for a leak
    'a private key': `-----BEGIN RSA ${'PRIVATE'} KEY-----`, amazon: `AKIA${repeat('A1B2', 4)}`, google: `AIza${repeat('abcde', 7)}`,
    github: `ghp_${repeat('a1', 18)}`, 'github, the new kind': `github_pat_${repeat('a1', 15)}`, gitlab: `glpat-${repeat('a1', 10)}`,
    anthropic: `sk-ant-${repeat('a1', 20)}`, stripe: `sk_live_${repeat('a1', 12)}`, slack: `xoxb-${repeat('12', 10)}`,
    telegram: `123456789:${repeat('Ab-1_', 7)}`, discord: `M${repeat('ab', 12)}.${repeat('a1', 3)}.${repeat('a1', 14)}`,
    digitalocean: `dop_v1_${repeat('0f', 32)}`, tailscale: `tskey-auth-${repeat('a1', 10)}`, facebook: `EAA${repeat('Ab1', 20)}`,
    'a signed token': `eyJ${repeat('a1', 10)}.eyJ${repeat('a1', 10)}.${repeat('a1', 10)}`, header: `Authorization: Bearer ${repeat('a1', 15)}`,
    'a line with its name': 'API_KEY=1234567890', 'a long password': `password: ${repeat('a1', 10)}`,
    'a name before it': `DB_PASSWORD=${repeat('a1', 10)}`, 'in bold': `**token:** ${repeat('a1', 10)}`, 'in bold, as code': `**Secret**: \`${repeat('a1', 10)}\``,
  };
  for (const [name, key] of Object.entries(keys)) test(name, () => expect(whyItStays(file, `Do not forget:\n${key}\n`)).toBe('key'));
});

test('words about keys, and a short password of a house, are notes like others', () => {
  for (const text of ['The spare key hangs behind the ladder.', `The wifi password: ${'sunny'}-day-42`, 'My token of love is a ring.', '**Password:** ask Ton.', 'The broken: a-very-long-word-here', 'The api key is with Ton.']) {
    expect(whyItStays(file, text)).toBeNull();
  }
});
