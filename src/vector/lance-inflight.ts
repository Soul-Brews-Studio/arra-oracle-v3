/**
 * Counts what is at work on a LanceDB handle. Closing a handle while it works (a version cleanup, a delete, a count, a
 * checkout) ends bun with a segfault that no try/catch stops, so a close waits here first.
 */
export const CLOSE_WAIT_MS = 30_000;

export class InFlight {
  private count = 0;
  private waiters: Array<() => void> = [];

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.count++;
    try { return await work(); } finally { if (--this.count === 0) this.waiters.splice(0).forEach((wake) => wake()); }
  }

  /** True once nothing is at work, false when `limitMs` passed first. No await may lie between a true and the close. */
  async idle(limitMs?: number): Promise<boolean> {
    const end = limitMs === undefined ? undefined : Date.now() + limitMs;
    while (this.count > 0) {
      if (end !== undefined && Date.now() >= end) return false;
      await new Promise<void>((resolve) => {
        const timer = end === undefined ? undefined : setTimeout(resolve, end - Date.now());
        this.waiters.push(() => { clearTimeout(timer); resolve(); });
      });
    }
    return true;
  }
}

/** Every call of these methods of `target` counts as work on its handle. */
export function counted(target: object, inFlight: InFlight, methods: string[]): void {
  const own = target as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const name of methods) {
    const method = own[name]!;
    own[name] = (...args) => inFlight.run(() => method.apply(target, args));
  }
}
