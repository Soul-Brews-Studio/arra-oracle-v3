/**
 * A start-over takes a vector of before over when nothing that makes it has changed: the same words, the same model, prepared in the same way. Asking for
 * all of them anew takes an embedder half an hour on 16,000 notes. What cannot be proven the same is asked for as before.
 */
import { createHash } from 'node:crypto';
import { getSetting, setSetting } from '@/db/index.ts';
import { embedTaskText } from '@/vector/embed-task-text.ts';
import { createEmbedderForModel, getEmbeddingModels } from '@/vector/factory.ts';
import type { VectorDocument } from '@/vector/types.ts';
import { farFrom } from './how-near.ts';

const MADE = 'own_vectors_made';
/** The model, and what it is really sent for a text: another prefix or another cut makes another mark by itself. */
function markOf(key: string): string {
  const { model } = getEmbeddingModels()[key]!, sent = embedTaskText(model, 'one word after another '.repeat(500), 'passage');
  return createHash('sha256').update(JSON.stringify([model, sent])).digest('hex');
}
/** Says how the vectors of this index were made. `first`: there was none before these. Two ways in one index make it unknown. */
export function markVectors(key: string, first: boolean): void {
  const mark = markOf(key), known = getSetting(MADE);
  if (known !== mark && (first || known)) setSetting(MADE, first ? mark : '');
}

/** What is written down now, and a way to write that again: vectors of before that stay in use were not made in the new way. */
export function rememberMark(): () => void {
  const was = getSetting(MADE);
  return () => setSetting(MADE, was);
}

/** So far a vector may lie from the one that the embedder makes of the same text today: it rounds a little, by what else is asked with it. */
const SAME = 0.01, SAMPLE = 8, PORTION = 1024;
const isVector = (one: number[], size: number) => one.length === size && one.some((n) => n !== 0) && one.every(Number.isFinite);

/** Is it still the same model? One can be replaced under its name. Gives the length of its vectors, or null. */
async function isSameModel(key: string, sample: VectorDocument[]): Promise<number | null> {
  const now = await createEmbedderForModel(getEmbeddingModels()[key]!).embed(sample.map((doc) => doc.document), 'passage').catch(() => []);
  const same = now.length === sample.length && sample.every(({ vector }, n) => isVector(vector!, now[n]!.length) && farFrom(vector!, now[n]!) <= SAME);
  return same ? now[0]!.length : null;
}

export interface Kept { kept: number; /** Nobody wrote down how the old ones were made. */ unknown: boolean }
/** `from`: the folder of the old vectors. `owed`: what needs one. `store` gets those that have theirs again, in portions. */
export async function keepVectors(from: string, key: string, owed: VectorDocument[], store: (docs: VectorDocument[]) => Promise<void>): Promise<Kept> {
  const made = getSetting(MADE);
  if (made !== markOf(key)) return { kept: 0, unknown: !made };
  const wanted = new Map(owed.map((doc) => [doc.id, doc])), { connect } = await import('@lancedb/lancedb');
  let kept = 0, size: number | null = null;
  try {
    const old = await connect(from), table = await old.openTable(getEmbeddingModels()[key]!.collection);
    let found: VectorDocument[] = [];
    const put = async () => {
      size ??= await isSameModel(key, found.slice(0, SAMPLE));
      const good = size === null ? [] : found.filter((doc) => isVector(doc.vector!, size!));
      if (good.length) await store(good);
      kept += good.length;
      found = [];
    };
    for await (const rows of table.query().select(['id', 'text', 'vector'])) {
      for (const { id, text, vector } of rows as Iterable<{ id: string; text: string; vector: Iterable<number> | null }>) {
        const doc = wanted.get(id);
        if (!doc || !vector || doc.document !== text) continue;
        wanted.delete(id);
        found.push({ ...doc, vector: [...vector] });
      }
      if (found.length < PORTION) continue;
      await put();
      if (size === null) break;
    }
    if (found.length) await put();
    old.close();
  } catch (error) { console.error('[own arra] the old vectors cannot be read:', error instanceof Error ? error.message : error); } // the rest is asked for
  return { kept, unknown: false };
}
