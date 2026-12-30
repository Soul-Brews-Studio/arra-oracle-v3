/**
 * Every question of the made-up lives, held against the notes: a wrong key would blame the arra for being right. What no test can say is whether a thing that
 * "nobody told" is really nowhere in the notes: that was read by eye, and `near` names the note that comes closest.
 */
import { describe, expect, test } from 'bun:test';
import { LIFE_NAMES, LIVES, notesOf, questionsOf, questionsOfTold, splitNotes, type Life, type Mark, type Note, type Question } from '@/own/friend/lives.ts';
import { wordStems } from '@/own/small-words.ts';

const bare = (text: string) => text.normalize('NFC').replace(/[\s*_`]+/g, '').toLowerCase();
const oneLine = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
const isThai = (text: string) => /[\u0e00-\u0e7f]/.test(text);
const everyQuestion = LIFE_NAMES.flatMap((life) => questionsOf(life).map((question) => ({ life, question, name: `${life} ${question.id}` })));
const notesById = new Map(LIFE_NAMES.map((life) => [life, new Map(notesOf(life).map((note) => [note.id, note]))]));
const noteOf = (life: Life, id: string | null | undefined): Note | undefined => notesById.get(life)!.get(id ?? '');
/** The names of the questions that break a rule: the list a person needs to put it right. */
const breaking = (rule: (question: Question, answer: Note | undefined, life: Life) => boolean) =>
  everyQuestion.filter(({ life, question }) => !rule(question, noteOf(life, question.answer), life)).map(({ name }) => name);

describe('the made-up lives', () => {
  // the measure knows a note by its text, and a person a miss by its question
  test('an id is given once, a question is asked once, and no note lies whole within another', () => {
    for (const life of LIFE_NAMES) {
      const notes = notesOf(life), questions = questionsOf(life), texts = notes.map(({ text }) => oneLine(text));
      expect(new Set(notes.map(({ id }) => id)).size).toBe(notes.length);
      expect([new Set(questions.map(({ id }) => id)).size, new Set(questions.map(({ q }) => bare(q))).size]).toEqual([questions.length, questions.length]);
      expect(texts.filter((text, n) => texts.some((other, m) => m !== n && other.includes(text)))).toEqual([]);
    }
  });

  test('a thing that was told has a note, and its answer stands in that note and in no other', () => {
    expect(breaking(({ kind, says }, answer) => (kind === 'none') === !answer && !!answer === !!says)).toEqual([]);
    expect(breaking(({ says }, answer) => !answer || bare(answer.text).includes(bare(says!)))).toEqual([]);
    expect(breaking(({ says }, answer, life) => !answer || notesOf(life).filter(({ text }) => bare(text).includes(bare(says!))).length === 1)).toEqual([]);
  });

  test('what changed points to the newer note, and names the older one', () => {
    expect(breaking(({ kind, old }, answer, life) => (kind === 'changed' ? noteOf(life, old)!.date < answer!.date : !old))).toEqual([]);
  });

  test('what nobody told names no note as its answer; the one that comes close is there', () => {
    expect(breaking(({ kind, answer, near }, _, life) => (kind === 'none' ? answer === null && (!near || !!noteOf(life, near)) : !near))).toEqual([]);
  });

  test('"the same words" share a word with the note, "the other language" is another one than the line that answers', () => {
    const line = (says: string, { text }: Note) => text.split(/\n+/).find((one) => bare(one).includes(bare(says))) ?? text;
    const shares = (q: string, { text }: Note) => [...wordStems(q)].some((word) => wordStems(text).has(word));
    const otherLanguage = (q: string, says: string, answer: Note) => isThai(q) !== isThai(line(says, answer));
    expect(breaking(({ kind, q }, answer) => kind !== 'plain' || shares(q, answer!))).toEqual([]);
    const any = ['none', 'changed'];
    expect(breaking(({ kind, q, says }, answer) => any.includes(kind) || (kind === 'otherlang') === otherLanguage(q, says!, answer!))).toEqual([]);
  });

  test('there are enough of each kind, of long notes, and of what was told last', () => {
    const least = { plain: 50, otherwords: 30, otherlang: 40, changed: 30, none: 50 }, all = Map.groupBy(everyQuestion, ({ question }) => question.kind);
    expect(everyQuestion.length).toBeGreaterThanOrEqual(200);
    expect(Object.entries(least).filter(([kind, n]) => (all.get(kind as Question['kind'])?.length ?? 0) < n)).toEqual([]);
    expect(everyQuestion.filter(({ question }) => question.near).length).toBeGreaterThanOrEqual(30); // asked about a thing that was told, but not that
    expect(LIFE_NAMES.flatMap(notesOf).filter(({ text }) => text.length > 400).length).toBeGreaterThanOrEqual(30);
    expect(LIFE_NAMES.flatMap(questionsOfTold).length).toBeGreaterThanOrEqual(40);
    expect(LIFE_NAMES.every((life) => splitNotes(life).told.length + splitNotes(life).written.length === notesOf(life).length)).toBe(true);
  });

  test('some are kept back from whoever sets a limit, some no rule was ever made with, and neither is a small part', () => {
    expect(LIVES).toMatchObject({ 'guest-house': 'kept', 'coffee-shop': 'kept', coach: 'unseen' });
    const asked = (mark: Mark) => everyQuestion.filter(({ life }) => LIVES[life] === mark).length;
    expect([asked('kept'), asked('unseen')].filter((questions) => questions < 50)).toEqual([]);
  });
});
