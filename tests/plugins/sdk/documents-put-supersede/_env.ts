/** Shared by the documents.put supersede tests (#3374). */
import { openTraceEnv, type TraceEnv } from '../_traces.ts';
import type { HostPutDoc } from '@/plugins/sdk/types.ts';

export type SupEnv = TraceEnv & { put(docs: HostPutDoc[], plugin?: string): ReturnType<NonNullable<import('@/plugins/sdk/types.ts').HostDocuments['put']>>; doc(id: string): Record<string, any> | undefined };
export async function openSupEnv(): Promise<SupEnv> {
  const env = await openTraceEnv();
  (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({}));
  const { createHost } = await import('@/plugins/sdk/host.ts');
  return Object.assign(env, {
    put: (docs: HostPutDoc[], plugin = 'relic') => createHost({ name: plugin, version: '1', dir: '/p', config: {}, host: { needs: ['documents.put'] } }).documents!.put!(docs),
    doc: (id: string) => (env.dbMod.sqlite.query('SELECT * FROM oracle_documents WHERE id = ?').get(id) as Record<string, any> | null) ?? undefined,
  });
}
export const LONG = (word: string) => Array.from({ length: 60 }, (_, i) => `${word} paragraph ${i}: ${'lorem ipsum dolor sit amet '.repeat(6)}`).join('\n\n');
export const HEAD = `import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;
`;
