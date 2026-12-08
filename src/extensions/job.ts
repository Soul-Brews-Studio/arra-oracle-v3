// The one timer loop every background job shares (design phase 4): read the config at start, run every
// intervalMs, never two runs at once (a slow sweep is not stacked on itself), errors logged, not thrown.
// It replaces three copies of the same setInterval code in src/workers/.
import type { Job } from './define.ts';

export type IntervalJobSpec<R> = {
  name: string;
  /** Read at start(): a job that is not enabled does not start. */
  config: () => { enabled: boolean; intervalMs: number };
  run: () => Promise<R>;
  /** First run this long after start, instead of waiting a whole interval. */
  firstRunAfterMs?: number;
  /** Told when the timer starts and stops, for the job's status in /api/health. */
  onRunning?: (running: boolean) => void;
  logger?: Pick<Console, 'error'>;
};

export type IntervalJob<R> = Job & { runOnce(): Promise<R | undefined>; isRunning(): boolean };

export function intervalJob<R>(spec: IntervalJobSpec<R>): IntervalJob<R> {
  let timer: ReturnType<typeof setInterval> | null = null, first: ReturnType<typeof setTimeout> | null = null;
  let busy: Promise<R | undefined> | null = null;
  /** A run while one is going returns that run's promise instead of starting a second. */
  const runOnce = (): Promise<R | undefined> => busy ??= spec.run().finally(() => { busy = null; });
  const tick = () => { void runOnce().catch((error) => (spec.logger ?? console).error(`[${spec.name}]`, error)); };
  return {
    name: spec.name,
    runOnce,
    start() {
      const config = spec.config();
      if (!config.enabled || timer) return;
      spec.onRunning?.(true);
      timer = setInterval(tick, config.intervalMs);
      if (spec.firstRunAfterMs !== undefined) first = setTimeout(tick, spec.firstRunAfterMs);
    },
    stop() {
      if (timer) clearInterval(timer);
      if (first) clearTimeout(first);
      timer = first = null;
      spec.onRunning?.(false);
    },
    isRunning: () => timer !== null,
  };
}
