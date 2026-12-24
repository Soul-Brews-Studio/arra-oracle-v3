/**
 * An embedder for one run, with its own patience: a question has little of it, `arra` much. A text that gets no vector comes back without numbers and
 * never stops the others: the embedder answers some texts with an error (one with half a letter in it, or one whose numbers it cannot say), and it can
 * go away at any moment.
 */
import type { EmbeddingProvider } from '@/vector/types.ts';

export interface Patience {
  /** ms for one request. */
  timeout: number;
  attempts: number;
  /** Is there time to find out why a request failed: the text, or an embedder that is gone? If not, it counts as gone. */
  ask: boolean;
}
export interface Asked {
  ask: EmbeddingProvider;
  /** It does not answer any more, not for a plain word either. Nothing else is asked then. */
  gone(): boolean;
}

/** The embedders read their patience from these names, once, when they are made. */
function madeWith({ timeout, attempts }: Patience, make: () => EmbeddingProvider): EmbeddingProvider {
  const names = { ORACLE_EMBED_TIMEOUT_MS: String(Math.ceil(timeout)), ORACLE_EMBED_ATTEMPTS: String(attempts), ORACLE_EMBED_BATCH_SIZE: '64' };
  const before = Object.keys(names).map((name) => [name, process.env[name]] as const);
  Object.assign(process.env, names);
  try { return make(); } finally {
    for (const [name, value] of before) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

export function askWith(patience: Patience, make: () => EmbeddingProvider): Asked {
  const made = madeWith(patience, make);
  let gone = false;
  const embed: EmbeddingProvider['embed'] = async (texts, type) => {
    if (!gone) try { return await made.embed(texts, type); } catch {
      gone = !patience.ask || !await made.embed(['word'], type).then((said) => said.length === 1, () => false);
    }
    return texts.map(() => []);
  };
  return { ask: { name: made.name, dimensions: made.dimensions, embed }, gone: () => gone };
}
