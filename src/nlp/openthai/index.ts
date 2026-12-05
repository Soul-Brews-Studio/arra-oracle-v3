// The shared OpenThai model, loaded once on first use, and the switches that turn its features on.
// Everything here is optional: without the model folder (bun scripts/openthai-fetch.ts) arra runs as before.
import { openThaiDir, openThaiInstalled } from './assets.ts';
import { OpenThai } from './core.ts';
import { OpenThaiWorker, type ThaiAnalyzer } from './client.ts';

export { OpenThai, openThaiDir, openThaiInstalled };
export type { Analysis, Entity, Span } from './core.ts';
export type { ThaiAnalyzer };

type Env = Record<string, string | undefined>;

export function thaiNlpConfig(env: Env = process.env) {
  return { ner: env.ORACLE_THAI_NER === '1', chunks: env.ORACLE_THAI_CHUNKS === '1', dir: openThaiDir(env) };
}

let shared: Promise<ThaiAnalyzer | null> | null = null;
let loadError: string | undefined;

/** The model on its own thread, or null when it is not installed or failed to load (the reason is in
 * thaiNlpStatus). A first small analysis proves it loads before anyone relies on it. */
export function getOpenThai(env: Env = process.env): Promise<ThaiAnalyzer | null> {
  if (!shared) {
    const dir = openThaiDir(env);
    if (!openThaiInstalled(dir)) {
      loadError = `not installed in ${dir} (bun scripts/openthai-fetch.ts)`;
      shared = Promise.resolve(null);
    } else {
      const worker = new OpenThaiWorker(dir);
      shared = worker.analyze(['ทดสอบ']).then(() => worker, (error) => {
        loadError = error instanceof Error ? error.message : String(error);
        worker.terminate();
        return null;
      });
    }
  }
  return shared;
}

export function thaiNlpStatus(env: Env = process.env) {
  const config = thaiNlpConfig(env);
  return { ...config, installed: openThaiInstalled(config.dir), ...(loadError ? { error: loadError } : {}) };
}

/** Test seam: forget the loaded model. */
export function resetOpenThaiForTests(): void { shared = null; loadError = undefined; }

/** True when the text has Thai letters (the model is only worth running on those). */
export function hasThai(text: string): boolean { return /[ก-๛]/.test(text); }
