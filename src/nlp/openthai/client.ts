// OpenThai behind a Worker thread, with the same analyze() as the in-thread model. The server uses this one.
import type { Analysis, Tasks } from './core.ts';

export type ThaiAnalyzer = { analyze(texts: string[], tasks?: Tasks): Promise<Analysis[]> };

export class OpenThaiWorker implements ThaiAnalyzer {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, { resolve: (r: Analysis[]) => void; reject: (e: Error) => void }>();

  constructor(private dir: string) {
    this.worker = new Worker(new URL('./worker-entry.ts', import.meta.url).href);
    this.worker.onmessage = (ev: MessageEvent) => {
      const { id, result, error } = ev.data as { id: number; result?: Analysis[]; error?: string };
      const p = this.pending.get(id);
      this.pending.delete(id);
      if (this.pending.size === 0) this.worker.unref();
      if (error) p?.reject(new Error(error)); else p?.resolve(result ?? []);
    };
    this.worker.unref();
  }

  analyze(texts: string[], tasks: Tasks = {}): Promise<Analysis[]> {
    const id = this.next++;
    this.worker.ref();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, dir: this.dir, texts, tasks });
    });
  }

  terminate(): void { this.worker.terminate(); }
}
