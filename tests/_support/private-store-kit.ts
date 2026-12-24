// A private space 'relic' with its own vector store in a temp data dir (#3436), and a fake embedder on a loopback port.
// The embedder gives each text one of 768 directions by its last word, so equal last words are neighbours. Made-up data only.
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { runAsOpenedPrivateSpace } from '@/middleware/private-token-mark.ts';
import { lanceStoreFor, modelRecordPath, type LanceStore } from '@/vector/lance-store.ts';
import { PrivateEmbedder } from '@/vector/private-embedder.ts';
import { PRIVATE_COLLECTION, privateStoreFor } from '@/vector/private-store.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const MODEL = 'fake-embed';
export const TOKEN = 'relic-made-up-token';
export const NO_PROXY_SET = Object.fromEntries(['http_proxy', 'https_proxy', 'all_proxy'].flatMap((key) => [[key, undefined], [key.toUpperCase(), undefined]]));

export function vectorOf(text: string, size = 768): number[] {
  const word = text.trim().split(/\s+/).at(-1) ?? '';
  const at = [...word].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % size, 7);
  return Array.from({ length: size }, (_, i) => (i === at ? 1 : 0.001));
}

type Answer = (input: string[], request: Request) => Response | Promise<Response>;
export const embedAnswer: Answer = (input) => Response.json({ embeddings: input.map((text) => vectorOf(text)) });

/** `asked` holds every text that reached it. Change `answer` to make it misbehave. */
export function fakeEmbedder(answer: Answer = embedAnswer) {
  const state = { asked: [] as string[], paths: [] as string[], answer };
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      const { input } = await request.json() as { input: string[] };
      state.asked.push(...input);
      state.paths.push(new URL(request.url).pathname);
      return state.answer(input, request);
    },
  });
  return Object.assign(state, { url: `http://127.0.0.1:${server.port}`, stop: () => server.stop(true) });
}

export function privateEnv(embedUrl: string, dataDir = tempDir('private-store-')): Record<string, string | undefined> {
  return {
    ...NO_PROXY_SET, ORACLE_DATA_DIR: dataDir, ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: `relic=${TOKEN},cedar=cedar-token`,
    ORACLE_PRIVATE_VECTOR_SPACES: 'relic', ORACLE_PRIVATE_EMBED_URL: embedUrl, ORACLE_PRIVATE_EMBED_MODEL: MODEL,
  };
}

/** Sets the environment for relic; returns its folder and the undo. The folder is not made. */
export function relicOn(embedUrl: string, more: Record<string, string | undefined> = {}) {
  const env = { ...privateEnv(embedUrl), ...more };
  return { dir: path.join(env.ORACLE_DATA_DIR!, 'private-vectors', 'relic'), undo: setEnv(env) };
}

export interface Row { id: string; text: string; tenant?: string }

/** What the write step will do later: the 0700 folder, the model record and the rows. */
export async function seedStore(dir: string, rows: Row[], collection: string = PRIVATE_COLLECTION, mode = 0o700): Promise<void> {
  fs.mkdirSync(dir, { recursive: true, mode });
  fs.writeFileSync(modelRecordPath(dir, collection), JSON.stringify({ model: MODEL, dimensions: 768 }));
  const row = ({ id, text, tenant = 'relic' }: Row) => ({ id, text, metadata: JSON.stringify({ tenant_id: tenant }), vector: vectorOf(text) });
  const db = await lancedb.connect(dir);
  const table = await db.createTable(collection, [row({ id: '__init__', text: '' }), ...rows.map(row)]);
  await table.delete("id = '__init__'");
  table.close();
  db.close();
}

export const asRelic = <T>(work: () => T): T => runAsOpenedPrivateSpace('relic', TOKEN, work);

/** Everything written to the console while `work` runs, as one string. */
export async function consoleOf(work: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [], names = ['log', 'info', 'warn', 'error', 'debug'] as const;
  const before = names.map((name) => console[name]);
  for (const name of names) console[name] = (...args: unknown[]) => { lines.push(args.map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack}` : Bun.inspect(arg))).join(' ')); };
  try { await work(); } finally { names.forEach((name, i) => { console[name] = before[i]!; }); }
  return lines.join('\n');
}

export async function errorOf(work: () => Promise<unknown>): Promise<Error & { code?: string }> {
  try { await work(); } catch (error) { return error as Error; }
  throw new Error('expected a refusal');
}

/** The two ways into the general opener, for tests that must hold for both: a made-up shared folder, and the private layer. */
export const DOORS = [
  { name: 'a shared folder', collection: 'made_up_shared', dir: () => path.join(process.env.ORACLE_DATA_DIR!, 'made-up-lancedb'), within: <T>(work: () => T): T => work(),
    open: (): Promise<LanceStore> => lanceStoreFor({ dir: DOORS[0]!.dir(), collection: 'made_up_shared', model: process.env.ORACLE_PRIVATE_EMBED_MODEL!, embedder: new PrivateEmbedder(process.env.ORACLE_PRIVATE_EMBED_URL!, MODEL) }) },
  { name: 'the private layer', collection: PRIVATE_COLLECTION, dir: () => path.join(process.env.ORACLE_DATA_DIR!, 'private-vectors', 'relic'), within: asRelic, open: (): Promise<LanceStore> => privateStoreFor('relic') },
];
