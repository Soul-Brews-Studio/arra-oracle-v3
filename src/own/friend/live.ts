/** The inner half of `arra friend`, in processes of their own whose arra is a made-up one: `tell` gives it a life, `ask` opens it again and asks. Prints JSON. */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { ask } from '../ask.ts';
import { quietly } from '../app.ts';
import { tell } from '../tell.ts';
import { readWhatIsNew } from '../up-to-date.ts';

/** Four made-up lives. The rules and limits of src/own/ask.ts were made with the questions of two of them; nobody looked at the questions of the two that are `kept` back. */
export const LIVES = { family: { kept: false }, 'print-shop': { kept: false }, 'guest-house': { kept: true }, 'coffee-shop': { kept: true } } as const;
export type Life = keyof typeof LIVES;
export interface Note { id: string; date: string; text: string }
export interface Question { id: string; kind: string; lang: string; q: string; answer: string | null }
export interface Asked extends Question { life: Life; told: boolean; level: 'sure' | 'unsure' | 'nothing'; shown: string[]; line?: string; ms: number }
export const lines = <T>(name: string): T[] => fs.readFileSync(path.join(import.meta.dir, name), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as T);
/** The last six things are told, the older ones lie there as dated files. */
const TOLD = 6;
const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

if (import.meta.main) {
  const [, , step, life] = process.argv as [string, string, 'tell' | 'ask', Life];
  const notes = lines<Note>(`${life}.jsonl`).sort((a, b) => (a.date < b.date ? -1 : 1)), dated = notes.slice(0, -TOLD), told = notes.slice(-TOLD);
  if (step === 'tell') {
    fs.mkdirSync(path.join(REPO_ROOT, 'life'), { recursive: true });
    for (const note of dated) fs.writeFileSync(path.join(REPO_ROOT, 'life', `${note.date} ${note.id}.md`), `${note.text}\n`);
    await quietly(() => readWhatIsNew());
    for (const note of told) tell(note.text);
    await quietly(() => readWhatIsNew());
  } else {
    const idOf = (file: string | null) => { const text = file ? plain(fs.readFileSync(file, 'utf8')) : ''; return notes.find((note) => text.includes(plain(note.text)))?.id ?? '?'; };
    const asked: Asked[] = [];
    await quietly(() => ask('hello')); // the first question opens the index
    for (const question of lines<Question>(`${life}-questions.jsonl`)) {
      const started = performance.now(), answer = await quietly(() => ask(question.q)), ms = performance.now() - started;
      asked.push({ ...question, life, told: told.some((note) => note.id === question.answer), level: answer.level, shown: answer.notes.map((note) => idOf(note.file)), line: answer.notes[0]?.line, ms });
    }
    console.log(JSON.stringify(asked));
  }
}
