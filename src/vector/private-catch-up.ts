/**
 * Brings a private space's own vector store in line with its notes (#3436): the job that works off private_vector_todo.
 *
 * It starts after a call that showed the space's token, one at a time per space, and never holds that call up. It does not
 * live on the call's mark: it starts outside every request context, and shows the caller's token again for each batch, so
 * a token that was changed meanwhile ends it. A failure ends it too; the ids stay on the list for a later such call, and
 * until a pause has passed no call starts a job for that space. The pause doubles with each failure in a row.
 */
import type { Database } from 'bun:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { runAsOpenedPrivateSpace, withTokenMark } from '@/middleware/private-token-mark.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { errorForLog, noteRef } from '@/util/log-text.ts';
import { assertStoresMayOpen, changePrivateStore, privateVectorsOpen } from './private-store.ts';
import { anyDue, countTry, nextDue, stillDue, takeOff, type Due } from './private-todo.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

const BATCH = 16;
const outside = AsyncLocalStorage.snapshot();
const running = new Map<string, Promise<void>>();
const askedAgain = new Set<string>();
const failed = new Map<string, { times: number; until: number }>();
/** `now` is here so a test can let time pass. */
export const retryPause = { firstMs: 5_000, maxMs: 300_000, now: () => Date.now() };

/** Runs a call of `tenantId`, inside its mark; when it has ended, the job starts if the space is switched on. */
export function catchUpAfter<T>(tenantId: string | undefined, headers: Headers, work: () => T): T {
  const result = work();
  const token = tenantId && privateVectorsOpen(tenantId) ? headers.get(TENANT_TOKEN_HEADER) : null;
  if (!tenantId || !token) return result;
  const start = () => startCatchUp(canonicalSpaceId(tenantId), token);
  if (result instanceof Promise) void result.then(start, start); else start();
  return result;
}

function startCatchUp(space: string, token: string): void {
  if (running.has(space)) { askedAgain.add(space); return; }
  if (retryPause.now() < (failed.get(space)?.until ?? 0)) return;
  // All of it outside, the end too: what follows a promise keeps the context it was written in.
  const job = outside(() => withTokenMark(undefined, new Headers(), () => catchUp(space, token)
    .catch((error) => console.warn(`[PrivateVectors] stopped until the next call: ${error instanceof VectorStoreUnavailable ? error.message : errorForLog(error)}`))
    .finally(() => { running.delete(space); if (askedAgain.delete(space)) startCatchUp(space, token); })));
  running.set(space, job);
}

/** Resolves when no job runs; for tests and the shutdown. */
export async function catchUpIdle(): Promise<void> {
  while (running.size) await Promise.all(running.values());
}

async function catchUp(space: string, token: string): Promise<void> {
  const { sqlite } = await import('@/db/index.ts');
  // The one way to the database here. Shutdown closes the stores before the database, and a look at a closed one opens it again.
  const open = () => { assertStoresMayOpen(); return sqlite; };
  while (anyDue(open(), space) && await runAsOpenedPrivateSpace(space, token, () => oneBatch(open, space)));
}

async function oneBatch(open: () => Database, space: string): Promise<boolean> {
  const due = nextDue(open(), space, BATCH);
  const change = (part: Due[], texts: Array<{ id: string; text: string }>, gone: string[]) => changePrivateStore(space, {
    texts, gone, still: () => stillDue(open(), space, part), done: () => takeOff(open(), space, part),
  });
  const gone = due.filter(({ text }) => text === null), texts = due.filter((row): row is Due & { text: string } => row.text !== null);
  try {
    if (gone.length) await change(gone, [], gone.map(({ id }) => id));
    if (texts.length) await change(texts, texts, []);
  } catch (error) {
    countTry(open(), space, due);
    const times = (failed.get(space)?.times ?? 0) + 1;
    failed.set(space, { times, until: retryPause.now() + Math.min(retryPause.maxMs, retryPause.firstMs * 2 ** (times - 1)) });
    console.warn(`[PrivateVectors] ${due.length} waiting, the first is ${noteRef(due[0]!.id)}`);
    throw error;
  }
  if (due.length) failed.delete(space);
  return due.length > 0;
}
