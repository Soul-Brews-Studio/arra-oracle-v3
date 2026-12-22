/**
 * `private-store fill` (#3436): the notes without a vector go on private_vector_todo, and the job of PR C
 * (private-catch-up.ts) works the list off in its own small batches. No second way of writing. The list is in the database, so
 * a stopped run goes on where it was.
 */
import { TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { catchUpAfter, catchUpIdle } from '@/vector/private-catch-up.ts';
import { lastError } from '@/vector/private-last-error.ts';
import { listForRemoval, nextDue, vectorsDue } from '@/vector/private-todo.ts';
import { Refused, type Context } from './context.ts';
import { openShared, sharedCollections } from './shared.ts';
import { idsOfSpace } from './shared-rows.ts';
import { listed, stateOf, type State } from './store-state.ts';

/** Runs of the job in a row that took nothing off the list before it is given up. */
const STALLS = 5;

export async function workOffList({ space, token, sqlite, log, within }: Context): Promise<void> {
  for (let stalled = 0; stalled < STALLS;) {
    const before = listed(sqlite, space).waiting;
    if (before === 0 || nextDue(sqlite, space, 1).length === 0) return;
    within(() => catchUpAfter(space, new Headers({ [TENANT_TOKEN_HEADER]: token }), () => {}));
    await catchUpIdle();
    const after = listed(sqlite, space).waiting;
    stalled = after < before ? 0 : stalled + 1;
    log(`waiting: ${after}`);
  }
}

/** Per shared collection: all rows, and those of this space. */
async function sharedCounts({ space, sqlite }: Context): Promise<{ total: number; own: number }> {
  let total = 0, own = 0;
  for (const at of sharedCollections()) { // status says which are left out
    const { store } = await openShared(at);
    try {
      const found = await idsOfSpace(store, sqlite, space, Number.MAX_SAFE_INTEGER);
      total += found.total;
      own += found.ids.length;
    } finally { await store.close().catch(() => {}); }
  }
  return { total, own };
}

export function printState(state: State, log: Context['log']): void {
  log(`notes: ${state.notes} (with text: ${state.embeddable.length}); vectors: ${state.vectors}; without a vector: ${state.missing.length}; vectors with no note: ${state.extra.length}`);
  log(`on the list: ${state.waiting} (failed before: ${state.failed})`);
}

export function printLastError(space: string, log: Context['log']): void {
  const last = lastError(space);
  if (last) log(`last error: ${last.name}${last.reason ? `: ${last.reason}` : ''} (${last.at})`);
}

export async function fill(context: Context): Promise<number> {
  const { args, space, sqlite, log, counts } = context;
  const before = await stateOf(context);
  printState(before, log);
  if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id>.'); return 0; }

  const shared = await sharedCounts(context);
  vectorsDue(sqlite, before.missing);
  listForRemoval(sqlite, space, before.extra);
  if (before.missing.length && listed(sqlite, space).waiting === 0) throw new Refused('the notes could not be put on the list');
  await workOffList(context);

  const after = await stateOf(context), sharedAfter = await sharedCounts(context);
  printState(after, log);
  printLastError(space, log);
  counts.vectorsBefore = before.vectors;
  counts.vectors = after.vectors;
  counts.waiting = after.waiting;
  const same = shared.total === sharedAfter.total && shared.own === sharedAfter.own;
  log(`shared store: ${shared.total} rows before, ${sharedAfter.total} after (of this space: ${shared.own}, ${sharedAfter.own})`);
  if (!same) log('the shared store changed during the run: a running server writes other spaces too; rows of this space there must not grow');
  const whole = after.missing.length === 0 && after.extra.length === 0 && after.waiting === 0;
  log(whole ? 'every note with text has a vector, no other vector is there, and each row is stamped with this space'
    : 'not complete: run it again (a note written meanwhile is also counted here)');
  return whole && same ? 0 : 1;
}
