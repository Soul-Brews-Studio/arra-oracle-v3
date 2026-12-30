/**
 * Counts what is at work on a LanceDB handle, and closes it. Closing a handle while it works (a version cleanup, a delete, a
 * count, a checkout) ends bun with a segfault that no try/catch stops. So the release runs in the same synchronous step that
 * finds nothing at work: no await lies between the two, and no caller can start on the handle in between.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export const CLOSE_WAIT_MS = 30_000;

/** New work on a handle whose close passed its limit. An error, never an empty answer. */
export class StoreClosing extends Error {
  constructor() { super('the vector store is closing and is still busy'); }
}

export class InFlight {
  private count = 0;
  private closing: { released: Promise<void>; release(): void; limitMs: number } | null = null;
  private readonly inside = new AsyncLocalStorage<true>();

  get isClosing(): boolean { return this.closing !== null; }

  /**
   * `work` on the handle. While a close is pending, new work waits for it (and then finds the handle closed, so it opens
   * another); past the close's limit it is refused. Work started by work that is running joins it.
   */
  async run<T>(work: () => Promise<T>): Promise<T> {
    while (this.closing && !this.inside.getStore()) {
      if (!(await within(this.closing.released, this.closing.limitMs))) throw new StoreClosing();
    }
    this.count++; // the same step that found no close pending
    try { return await this.inside.run(true, work); } finally {
      if (--this.count === 0) this.closing?.release(); // before the caller of this work goes on
    }
  }

  /** `release` runs as soon as nothing is at work. False when that is not within `limitMs`; it still runs then. */
  close(release: () => void, limitMs: number): Promise<boolean> {
    if (!this.closing) {
      let done!: () => void;
      const released = new Promise<void>((resolve) => { done = resolve; });
      this.closing = { released, limitMs, release: () => { this.closing = null; try { release(); } finally { done(); } } };
    }
    const { released } = this.closing;
    if (this.count === 0) this.closing.release();
    return within(released, limitMs);
  }
}

/** True when `work` is done, well or badly, within `ms`; false when the time passed first. */
export function within(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => { timer = setTimeout(resolve, ms, false); });
  return Promise.race([work.then(() => true, () => true), late]).finally(() => clearTimeout(timer));
}

/** Every call of these methods of `target` counts as work on its handle. */
export function counted(target: object, inFlight: InFlight, methods: string[]): void {
  const own = target as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const name of methods) {
    const method = own[name]!;
    own[name] = (...args) => inFlight.run(() => method.apply(target, args));
  }
}
