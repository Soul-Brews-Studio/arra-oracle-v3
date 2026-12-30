/**
 * An older build left private notes in shared folders and copies of them in other spaces; `notes move-private-files` puts
 * that right, and a person has to run it. A server with private spaces counts once, after it listens, what is left, off the
 * server thread, and says so in one log line and in /api/health until it is 0. While health is asked it counts again from time to time, also when nothing was
 * left: a program of an older build that nobody stopped, or a person, can still put such a note there. Numbers only: health answers without a token.
 */
import { REPO_ROOT } from '../config.ts';
import { sqlite } from '../db/index.ts';
import { countOnWorker, workerAvailable } from '../db/background-count.ts';
import type { PrivateLeft } from '../cli/notes/left-count.ts';
import { closedSince, refreshClosed, storeClosed, type Closed } from '../indexer/closed-notes.ts';
import { keepPrivateSince } from '../indexer/private-since.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { rememberPrivateSpaces } from '../vault/private-setting.ts';

export { keepListForHere } from '../indexer/closed-notes.ts';

export const DRY_RUN = 'bun run src/cli/index.ts notes move-private-files';
/** Something was left: health asks for a new count this long after the last one, so the warning goes without a restart. */
export const RECHECK_MS = 30_000;
/** Nothing was left: a count reads every shared note, so this one is made more rarely. */
export const RECHECK_CLEAN_MS = 600_000;
export type PrivateNotesHealth = ({ status: 'warning'; warning: string; run: string } & PrivateLeft) | { status: 'look'; unsure: number; quotes: number; handoffs: number; run: string } | { status: 'counting' | 'not counted' };
type Count = () => Promise<PrivateLeft>;

/** The list of what is closed is made new with every count (src/indexer/closed-notes.ts): on the worker, and written down here. */
const countLeft: Count = async () => {
  if (workerAvailable(sqlite)) {
    const since = closedSince(sqlite);
    const { left, closed } = await countOnWorker<{ left: PrivateLeft; closed: Closed }>('privateNotesLeft', sqlite, undefined, { root: REPO_ROOT });
    storeClosed(sqlite, closed, since);
    return left;
  }
  refreshClosed(sqlite);
  return (await import('../cli/notes/left-count.ts')).countPrivateLeft(sqlite, REPO_ROOT, await (await import('../cli/notes/vector-files.ts')).ownVectorFiles());
};

let state: { left: PrivateLeft | null; at: number } | null = null;
let running: Promise<void> | null = null;
const some = (left: PrivateLeft) => left.copies + left.files + left.vectors > 0;
const clean = (left: PrivateLeft) => !some(left) && !left.unsure && !left.quotes && !left.handoffs;
const says = ({ copies, files, vectors }: PrivateLeft) => `${copies} row(s) of other spaces with text of a private space, ${files} private note file(s) in a shared folder${vectors ? `, ${vectors} vector(s) of removed copies` : ''}`;

/** Count now. Without a private space nothing is counted. */
export function countPrivateNotes(count: Count = countLeft): Promise<void> {
  if (privateSpaces().size === 0) { state = null; return Promise.resolve(); }
  const first = state === null, before = state?.left;
  state ??= { left: null, at: 0 };
  return running ??= count().then((left) => {
    if (some(left) && !(before && some(before))) console.warn(`[Private spaces] ${says(left)}. No index run and no vault sync before they are moved. Dry run: ${DRY_RUN}`);
    state = { left, at: Date.now() };
  }, () => {
    if (first || before) console.warn(`[Private spaces] could not count what an older build left outside its space. Dry run: ${DRY_RUN}`);
    state = { left: null, at: Date.now() };
  }).finally(() => { running = null; });
}

/**
 * For a server that listens already: nobody waits for the count. From now on a private space writes into its own folder (private-since.ts), and
 * that time is taken in the turn that opened the port: the server before is gone, and nobody has written anything here yet.
 */
export function countPrivateNotesSoon(): void {
  if (privateSpaces().size > 0) try { keepPrivateSince(sqlite); } catch { /* nobody may write there: whoever makes the list tries again */ }
  setTimeout(() => { try { rememberPrivateSpaces(sqlite); } catch { /* read only */ } void countPrivateNotes(); }, 50).unref();
}

/** For /api/health: nothing when there is no private space, or when the count is 0. */
export function privateNotesHealth(now = Date.now(), count?: Count): PrivateNotesHealth | undefined {
  if (!state) return undefined;
  const nothing = state.left !== null && clean(state.left);
  if (state.at > 0 && now - state.at >= (nothing ? RECHECK_CLEAN_MS : RECHECK_MS)) void countPrivateNotes(count);
  if (nothing) return undefined;
  if (!state.left) return { status: state.at ? 'not counted' : 'counting' };
  if (!some(state.left)) return { status: 'look', unsure: state.left.unsure, quotes: state.left.quotes, handoffs: state.left.handoffs, run: `${DRY_RUN} --names` };
  return { status: 'warning', ...state.left, warning: `${says(state.left)}. No index run and no vault sync before they are moved.`, run: DRY_RUN };
}
