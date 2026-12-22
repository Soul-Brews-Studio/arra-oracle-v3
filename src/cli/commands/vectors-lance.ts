/** Arguments of `vectors copy-to-lance` and `vectors compare-lance` (#3458). No default paths: the operator names both stores. */
import fs from 'node:fs';
import path from 'node:path';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { modelRecordPath } from '@/vector/lance-folder.ts';

const USAGE = 'usage: vectors copy-to-lance|compare-lance --from <vectors.db> --db <oracle.db> --to <dir> (--private <a,b> | --no-private-spaces) '
  + '[--collection <name>] [--model <collection>=<model>] [--apply]  (copy is a dry run unless --apply; ORACLE_PRIVATE_SPACES counts as --private)';
const FLAGS = new Set(['--from', '--db', '--to', '--private', '--collection', '--model']);

export function parseLanceArgs(args: string[]) {
  const values: Record<string, string[]> = {};
  const switches = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--apply' || arg === '--no-private-spaces') switches.add(arg);
    else if (FLAGS.has(arg) && args[i + 1] !== undefined && !args[i + 1]!.startsWith('--')) (values[arg] ??= []).push(args[++i]!);
    else return null;
  }
  const [from, db, to] = ['--from', '--db', '--to'].map((flag) => values[flag]?.[0]);
  if (!from || !db || !to) return null;
  const spaces = [...new Set([...privateSpaces(), ...privateSpaces((values['--private'] ?? []).join(','))])];
  if (switches.has('--no-private-spaces') === spaces.length > 0) return null; // one of the two must be said, not both
  const models = Object.fromEntries((values['--model'] ?? []).map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]).filter(([name]) => name));
  return { from: path.resolve(from), db: path.resolve(db), to: path.resolve(to), privateSpaces: spaces, collection: values['--collection']?.[0], models, apply: switches.has('--apply') };
}

export async function lanceCommand(command: 'copy-to-lance' | 'compare-lance', args: string[]): Promise<number> {
  const options = parseLanceArgs(args);
  if (!options) { console.error(USAGE); return 1; }
  const log = (line: string) => console.log(line);
  try {
    if (command === 'copy-to-lance') {
      const { runCopy } = await import('@/vector/copy/run.ts');
      return (await runCopy({ ...options, log })).ok ? 0 : 1;
    }
    const { runCompare } = await import('@/vector/copy/compare.ts');
    const { createEmbedderForModel, getEmbeddingModels } = await import('@/vector/factory.ts');
    const embedderFor = ({ name }: { name: string }) => {
      const preset = Object.values(getEmbeddingModels()).find((model) => model.collection === name || `${model.collection}_entities` === name);
      if (!preset) throw new Error(`${name}: no configured model embeds this collection; pass --collection to compare another`);
      const copiedWith = (JSON.parse(fs.readFileSync(modelRecordPath(options.to, name), 'utf8')) as { model?: string }).model;
      if (preset.model !== copiedWith) throw new Error(`${name}: it was copied as made by ${copiedWith}, the configuration asks ${preset.model}`);
      return createEmbedderForModel(preset);
    };
    return (await runCompare({ ...options, embedderFor, log })).ok ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
