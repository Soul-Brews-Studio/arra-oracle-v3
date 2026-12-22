/** Which model the rows of a collection came from (#3458): the server's identity record beside the file, or `--model`. */
import fs from 'node:fs';
import type { SourceCollection } from './source.ts';

type Entry = { adapter?: string; collection?: string; model_name?: string; dimension?: number };

export function modelOf(from: string, { name, dimensions }: SourceCollection, given: Record<string, string> = {}): string {
  if (given[name]) return given[name];
  let entries: Entry[] = [];
  try { entries = Object.values(JSON.parse(fs.readFileSync(`${from}.embedder-identity.json`, 'utf8')).collections) as Entry[]; } catch { /* asked for below */ }
  const names = new Set(entries.filter((entry) => entry.adapter === 'sqlite-vec' && entry.collection === name && entry.dimension === dimensions).map((entry) => entry.model_name));
  const [model, more] = [...names];
  if (!model || more) throw new Error(`${name}: cannot say which model its rows came from; pass --model ${name}=<model>`);
  return model;
}
