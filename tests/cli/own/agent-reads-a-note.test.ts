/** What `ask` and `read` give an agent of a note with a key in it: the note without the key, also where it is cut into pieces. The keys here are made up. */
import { agentOf, type Agent } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const here = ownArra('agent-reads-a-note'), HIDDEN = '[a key, not shown]';
const letters = (n: number) => Array.from({ length: n }, (_, i) => 'abcdefghjkmnpqrstuvwxyz23456789'[(i * 7 + (i >> 3)) % 31]).join('');
const key = `ghp_${letters(60)}`, word = letters(24);
/** Any eight letters of it that follow each other are too many. */
const partOf = (text: string, secret: string) => Array.from({ length: secret.length - 7 }, (_, i) => secret.slice(i, i + 8)).filter((part) => text.toLowerCase().includes(part.toLowerCase()));
let agent: Agent;

const pem = `-----BEGIN ${'PRIVATE'} KEY-----\n${Array.from({ length: 40 }, (_, n) => letters(64 + n).slice(n)).join('\n')}\n-----END ${'PRIVATE'} KEY-----`;
here.put('notes/short.md', `The harbour robot logs in with ${key} since May.\n`);
here.put('notes/one line.md', `The lighthouse robot ${'blinks and '.repeat(70)}`.slice(0, 780) + ` ${key} and the lighthouse robot sleeps at nine. ${'It hums. '.repeat(100)}\n`);
here.put('notes/block.md', `# Windmill\n\nThe windmill has a certificate.\n\n${pem}\n\nThe windmill turns at dawn.\n`);
here.put('notes/very long.md', `${'The submarine dives again.\n'.repeat(740)}`.slice(0, 19_970) + `\n${key}\n\nThe submarine is yellow.\n`);
beforeAll(async () => { await here.arra(['notes']); agent = await agentOf(here); });
afterAll(async () => { await agent.end(); });

test('a short note comes whole, but for the key', async () => {
  expect((await agent.call('ask', { question: 'harbour robot' })).text).toContain(`The harbour robot logs in with ${HIDDEN} since May.`);
  expect((await agent.call('read', { file: '~/notes/short.md' })).text).toBe(`~/notes/short.md\n\nThe harbour robot logs in with ${HIDDEN} since May.`);
});

test('a key that lies in two pieces of a note is in neither', async () => {
  for (const [question, piece] of [['lighthouse blinks', /~\/notes\/one line\.md\nThe lighthouse robot/], ['sleeps at nine hums', /sleeps at nine/]] as const) {
    const { text } = await agent.call('ask', { question, many: 15 });
    expect(text).toMatch(piece);
    expect(text).toContain(HIDDEN);
    expect(partOf(text, key)).toEqual([]);
  }
});

test('nor is a private key of many lines', async () => {
  const { text } = await agent.call('ask', { question: 'windmill', many: 15 }), { text: whole } = await agent.call('read', { file: '~/notes/block.md' });
  for (const line of pem.split('\n').slice(1, -1)) { expect(text).not.toContain(line); expect(whole).not.toContain(line); }
  expect(whole).toContain(`certificate.\n\n${HIDDEN}\n\nThe windmill turns at dawn.`);
});

test('a key where a long file is cut is not begun either', async () => {
  const { text } = await agent.call('read', { file: '~/notes/very long.md' });
  expect(partOf(text, key)).toEqual([]);
  expect(text).toContain('more in the file)');
});

test('the name of a told note does not say it, and is still good for read and forget', async () => {
  const { text } = await agent.call('remember', { text: `password: ${word} is for the greenhouse` }), file = /: (~\/.+)$/m.exec(text)![1]!;
  expect(partOf(text, word)).toEqual([]);
  const { text: asked } = await agent.call('ask', { question: 'greenhouse' });
  expect(asked).toContain(file);
  expect(partOf(asked, word)).toEqual([]);
  expect((await agent.call('read', { file })).text).toBe(`${file}\n\npassword: ${HIDDEN} is for the greenhouse`);
  const { text: gone, wrong } = await agent.call('forget', { file });
  expect(wrong).toBe(false);
  expect(partOf(gone, word)).toEqual([]);
  const aside = path.join(here.home, /into ~\/(\S+)\. A key/.exec(gone)![1]!);
  expect(fs.readdirSync(aside).map((name) => fs.readFileSync(path.join(aside, name), 'utf8'))).toContain(`password: ${word} is for the greenhouse\n`);
  expect((await agent.call('ask', { question: 'greenhouse' })).text).not.toContain('for the greenhouse');
});

test('nor when its file is gone and only the index has its words', async () => {
  const { text } = await agent.call('remember', { text: `token: ${word} opens the orchard gate` }), file = /: (~\/.+)$/m.exec(text)![1]!;
  expect((await agent.call('ask', { question: 'orchard gate' })).text).toContain(file);
  const dir = path.join(here.root, 'ψ/memory/learnings'), real = fs.readdirSync(dir).find((name) => name.includes('token'))!;
  fs.renameSync(path.join(dir, real), path.join(here.home, 'away.md'));
  const said = (await agent.call('read', { file })).text;
  expect(said).toStartWith(`${file} is not there now`);
  expect(partOf(said, word)).toEqual([]);
});

test('two notes that differ only by a key in their names are not mixed up', async () => {
  const names: string[] = [];
  for (const one of [letters(20), letters(40).slice(20)]) names.push(/: (~\/.+)$/m.exec((await agent.call('remember', { text: `token: ${one}` })).text)![1]!);
  expect(names[0]).toBe(names[1]!);
  for (const tool of ['read', 'forget']) expect(await agent.call(tool, { file: names[0] })).toMatchObject({ wrong: true, text: expect.stringContaining('2 notes are named like that') });
});

test('the person sees the note as it is', async () => {
  expect((await here.arra(['harbour', 'robot'])).out).toContain(key);
});
