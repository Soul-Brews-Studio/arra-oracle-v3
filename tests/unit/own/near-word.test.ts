/** A slip of the finger is a word that is nearly another one. Ordinary short words are not. */
import { expect, test } from 'bun:test';
import { nearest, slips } from '@/own/near-word.ts';

const names = ['again', 'friend', 'remember', 'search', 'list', 'learn', 'read', 'mine', 'status'];

test('a letter that is wrong, missing or too many, and two in the wrong order, are one slip each', () => {
  const one = [['serch', 'search'], ['agian', 'again'], ['friennd', 'friend'], ['stetus', 'status']] as const;
  expect(one.map(([typed, meant]) => slips(typed, meant))).toEqual([1, 1, 1, 1]);
  expect(slips('again', 'again')).toBe(0);
});

test('the word that was meant is found', () => {
  const typed = { agian: 'again', frend: 'friend', remeber: 'remember', rememberr: 'remember', serach: 'search', lsit: 'list', staus: 'status' };
  expect(Object.keys(typed).map((word) => nearest(word, names))).toEqual(Object.values(typed));
});

test('an ordinary word is not taken for one of them', () => {
  expect(['wine', 'lost', 'road', 'key', 'march', 'garden', 'constructor'].map((word) => nearest(word, names))).toEqual(Array(7).fill(undefined));
});

test('of two that are equally near the first one is said', () => expect(nearest('leard', ['learn', 'leads'])).toBe('learn'));
