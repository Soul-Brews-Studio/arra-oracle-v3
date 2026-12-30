/** How far two meanings lie from each other, by the embedder of this arra: 0 is the same, 1 is nothing in common. */
import { createEmbedderForModel, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { quietly } from './app.ts';
import { askWith } from './ask-embedder.ts';

export type Meaning = number[];

/** What the question means, and what each of these texts means. */
export async function meaningsOf(question: string, texts: string[]): Promise<{ asked: Meaning; given: Meaning[] }> {
  const models = getEmbeddingModels(), embedder = createEmbedderForModel(models[primaryModelKey(models)]!);
  const [[asked], given] = await quietly(() => Promise.all([embedder.embed([question], 'query'), embedder.embed(texts, 'passage')]));
  return { asked: asked!, given };
}

/** ms. It is for the order only, so nobody waits as long for it as for an answer (meaning.ts). */
const PATIENCE = 600;
export interface Titled { title: string; text: string }
/** How far each of these lies from the question when it is said which note it is from. Null: it took too long, or a text was refused. */
export async function farWithTitles(question: string, all: Titled[]): Promise<number[] | null> {
  const models = getEmbeddingModels(), model = models[primaryModelKey(models)]!;
  const { ask } = askWith({ timeout: PATIENCE, attempts: 1, ask: false }, () => createEmbedderForModel(model));
  // embeddinggemma has learned a place for the title: a text with it goes as it is (vector/embed-task-text.ts writes `title: none`)
  const texts = model.model.includes('embeddinggemma')
    ? ask.embed(all.map(({ title, text }) => `title: ${title || 'none'} | text: ${text}`))
    : ask.embed(all.map(({ title, text }) => (title ? `${title}\n${text}` : text)), 'passage');
  const [[asked], given] = await quietly(() => Promise.all([ask.embed([question], 'query'), texts]));
  return asked?.length && given.every((one) => one.length) ? given.map((one) => farFrom(asked, one)) : null;
}

const dot = (one: Meaning, other: Meaning) => one.reduce((sum, part, n) => sum + part * other[n]!, 0);
export const farFrom = (one: Meaning, other: Meaning): number => 1 - dot(one, other) / Math.sqrt(dot(one, one) * dot(other, other));
