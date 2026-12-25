/**
 * A made-up life that cannot be measured costs that life only: `arra friend` names it with the reason, counts the others, and of one whose `arra again` failed
 * what was asked before that.
 */
import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { LIFE_NAMES, questionsOf } from '@/own/friend/lives.ts';
import { type Said, ownArra } from '@tests/_support/own-arra-kit.ts';

/** The landlady's disk is full, and the coach's `arra again` says in a sentence that it did nothing: that is no result of the measure. */
const FAULTS = `
const [, , step, life] = process.argv;
if (step === 'tell' && life === 'landlady') await import('${path.resolve(import.meta.dir, '../../_support/full-disk.ts')}');
if (step === 'again' && life === 'coach') Bun.plugin({ name: 'again', setup(build) {
  const contents = 'export const againCommand = async () => { console.log("I changed nothing."); return 1; };';
  build.onLoad({ filter: /own\\/again-say\\.ts$/ }, () => ({ contents, loader: 'ts' }));
} });
`;
const here = ownArra('friend-one-life-fails');
let said: Said;
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The spare key hangs behind the blue cupboard.\n');
  await here.arra(['notes']);
  said = await here.arra(['friend'], { preload: here.put('faults.ts', FAULTS) });
}, 60_000);

test('each is named with its reason, and the exit code says that not all was done', () => {
  expect(said.out).toContain('\nNot measured: landlady (ENOSPC: no space left on device, write).\n');
  expect(said.out).toContain('\nNot measured: coach after "arra again" (arra again did not work).\n');
  expect(said.code).toBe(1);
});

test('the others are counted, the coach too, and no number stands there for after "arra again"', () => {
  const others = LIFE_NAMES.filter((life) => life !== 'landlady');
  expect(said.out).toContain(`\nMeasured now on ${others.length} made-up lives: `);
  expect(said.out).toContain(`, ${others.flatMap(questionsOf).length} questions asked.\n`);
  expect(said.out).toMatch(/told, then closed +\d+ of \d+ at once, \d+ reopened\n/);
});
