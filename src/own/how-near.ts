/** How far two meanings lie from each other, by the embedder of this arra: 0 is the same, 1 is nothing in common. */
import { createEmbedderForModel, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { quietly } from './app.ts';

export type Meaning = number[];

/** What the question means, and what each of these texts means. */
export async function meaningsOf(question: string, texts: string[]): Promise<{ asked: Meaning; given: Meaning[] }> {
  const models = getEmbeddingModels(), embedder = createEmbedderForModel(models[primaryModelKey(models)]!);
  const [[asked], given] = await quietly(() => Promise.all([embedder.embed([question], 'query'), embedder.embed(texts, 'passage')]));
  return { asked: asked!, given };
}

const dot = (one: Meaning, other: Meaning) => one.reduce((sum, part, n) => sum + part * other[n]!, 0);
export const farFrom = (one: Meaning, other: Meaning): number => 1 - dot(one, other) / Math.sqrt(dot(one, one) * dot(other, other));
