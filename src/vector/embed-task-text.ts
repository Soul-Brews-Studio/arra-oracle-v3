import type { EmbedType } from './types.ts';

/** What is really sent for `text`: cut to 2000 characters, with the task prompt its model was trained on. */
export function embedTaskText(model: string, text: string, type?: EmbedType): string {
  let truncated = text.length > 2000 ? text.slice(0, 2000) : text;
  const isQwen3 = model.includes('qwen3-embedding');
  const isE5 = model.includes('multilingual-e5') || model.includes('/e5-');
  const isBge = model.includes('bge');
  const isNemotron = model.includes('nemotron');
  // EmbeddingGemma v1/v2 task prompts (sentence-transformers config); +0.03 MRR on arra docs, 2026-11-20
  const isGemma = model.includes('embeddinggemma');
  if (type === 'query') {
    if (isQwen3) {
      truncated = `Instruct: Given a search query, retrieve relevant passages that answer the query\nQuery: ${truncated}`;
    } else if (isGemma) {
      truncated = `task: search result | query: ${truncated}`;
    } else if (isBge || isE5 || isNemotron) {
      truncated = `query: ${truncated}`;
    }
  } else if (type === 'passage') {
    if (isGemma) {
      truncated = `title: none | text: ${truncated}`;
    } else if (isBge || isE5 || isNemotron) {
      truncated = `passage: ${truncated}`;
    }
  }
  return truncated;
}
