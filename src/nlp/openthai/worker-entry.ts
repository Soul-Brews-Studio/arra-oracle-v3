// The model's own thread. onnxruntime-node's run() is synchronous under its promise (it runs inside setImmediate),
// and the dictionary pass is plain JavaScript: on the server's one thread a batch of 16 documents stalled every
// request for up to 572 ms. Here it stalls nothing but itself.
import { OpenThai, type Tasks } from './core.ts';

declare const self: { onmessage: ((ev: MessageEvent) => void) | null; postMessage(msg: unknown): void };
let model: Promise<OpenThai> | null = null;

self.onmessage = async (ev: MessageEvent) => {
  const { id, dir, texts, tasks } = ev.data as { id: number; dir: string; texts: string[]; tasks: Tasks };
  try {
    model ??= OpenThai.load(dir);
    self.postMessage({ id, result: await (await model).analyze(texts, tasks) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
