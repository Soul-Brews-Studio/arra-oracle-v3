/**
 * What is shown of a note: the sentences that say it, up to 220 letters. In a short note the question's words find them. A long one holds many things, so the embedder is
 * asked which of its passages is nearest: that also works when the question is in another language, where no word is the same.
 */
import { createEmbedderForModel, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { quietly } from './app.ts';
import { wordStems } from './small-words.ts';

const LONG = 220, MOST = 60;
const clean = (line: string) => line.replace(/^\s{0,3}(?:[-*+]|\d+[.)]|>)\s+/, '').replace(/^\s*\[[ xX]\]\s*/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]{1,3}(\S(?:.*?\S)?)[*_`]{1,3}/g, '$1').trim();

/** Thai has no full stop: a long line is cut at its spaces, beside the words that were asked for. */
function shorten(line: string, asked: Set<string>): string {
  if (line.length <= LONG) return line;
  const words = line.split(' '), hit = Math.max(0, words.findIndex((word) => [...wordStems(word)].some((one) => asked.has(one))));
  let from = hit, to = hit + 1;
  const size = () => words.slice(from, to).join(' ').length;
  while (size() < LONG && (from > 0 || to < words.length)) { if (to < words.length) to++; if (from > 0 && size() < LONG) from--; }
  const text = words.slice(from, to).join(' ');
  return `${from > 0 ? '… ' : ''}${text.length > LONG + 40 ? text.slice(0, LONG) : text}${to < words.length || text.length > LONG + 40 ? ' …' : ''}`;
}

interface Sentence { row: number; text: string; heading: boolean }
const sentences = (content: string): Sentence[] => content.replace(/\n---\n\*Added via Oracle Learn\*\s*$/, '').split('\n').flatMap((line, row) => (/^\s*#/.test(line)
  ? [{ row, text: line.replace(/^\s*#+\s*/, '').trim(), heading: true }]
  : line.split(/(?<=[.!?。])\s+(?=[\p{Lu}\p{Script=Thai}\d"“])/u).map((text) => ({ row, text: clean(text), heading: false })))).filter(({ text }) => /[\p{L}\p{N}]/u.test(text));

/** This sentence and those after it in the same line, as far as there is room: the answer is often in the next one. */
function passage(all: Sentence[], at: number): string {
  let text = all[at]!.text;
  for (const next of all.slice(at + 1)) { if (next.row !== all[at]!.row || text.length + next.text.length >= LONG) break; text += ` ${next.text}`; }
  return text;
}

/** By words alone: the sentence with most of the question's words, else the first that is no heading. `more`: with the ones after it. */
export function bestLine(content: string, question: string, more = false): string {
  const asked = wordStems(question), all = sentences(content);
  const best = all.map((one, at) => ({ ...one, at, held: held(one.text, asked) })).sort((a, b) => b.held - a.held || Number(a.heading) - Number(b.heading) || a.at - b.at)[0];
  return best ? shorten(more ? passage(all, best.at) : best.text, asked) : content.trim().slice(0, LONG);
}

/** The passages of a note, headings left out. */
const passagesOf = (content: string): string[] => { const all = sentences(content); return all.flatMap((one, at) => (one.heading ? [] : [passage(all, at)])); };
const dot = (a: number[], b: number[]) => a.reduce((sum, one, n) => sum + one * b[n]!, 0), farFrom = (a: number[], b: number[]) => 1 - dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));

/** Two passages that come equally near: the one with more of the question's words is shown. All of them are worth this much distance. */
const WORDS = 0.1;
const held = (text: string, asked: Set<string>) => { const words = wordStems(text); let n = 0; for (const word of asked) if (words.has(word)) n++; return asked.size ? n / asked.size : 0; };

export interface Near { distance: number; text: string }
/**
 * How near each long note comes, by its nearest passage. A piece of 800 letters about five things is near to nothing, above all when the question is in another
 * language; its passages are as short as a note a person tells, so the same limits hold for them. Short notes are not in the answer: their own distance says it.
 */
export async function nearestPassages(notes: Array<{ id: string; content: string }>, question: string): Promise<Map<string, Near>> {
  const out = new Map<string, Near>(), long = notes.filter((note) => note.content.length > LONG * 2).map((note) => ({ id: note.id, passages: passagesOf(note.content) })), texts = [...new Set(long.flatMap((note) => note.passages))].slice(0, MOST), models = getEmbeddingModels();
  if (!texts.length) return out;
  try {
    const embedder = createEmbedderForModel(models[primaryModelKey(models)]!), [[asked], given] = await quietly(() => Promise.all([embedder.embed([question], 'query'), embedder.embed(texts, 'passage')]));
    const far = new Map(texts.map((text, at) => [text, farFrom(asked!, given[at]!)])), words = wordStems(question);
    for (const { id, passages } of long) {
      const known = passages.filter((text) => far.has(text)), rank = new Map(known.map((text) => [text, far.get(text)! - WORDS * held(text, words)]));
      const best = known.sort((a, b) => rank.get(a)! - rank.get(b)!)[0];
      if (best) out.set(id, { distance: Math.min(...known.map((text) => far.get(text)!)), text: shorten(best, words) });
    }
  } catch { /* the embedder went away after the search: the notes keep the distance they have */ }
  return out;
}
