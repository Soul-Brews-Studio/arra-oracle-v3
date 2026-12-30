import type { Browser } from './browser-tabs';

/** Opens this Studio and runs each job once, right before the storage call with its number. True when every job had its turn. */
export function openWhile(browser: Browser, jobs: Array<[number, () => void]>): boolean {
  const start = browser.calls;
  const waiting = [...jobs];
  let busy = false;
  browser.fault = (n) => {
    if (busy || !waiting.length || n - start < waiting[0]![0]) return;
    busy = true;
    waiting.shift()![1]();
    busy = false;
  };
  browser.open().ask();
  browser.fault = () => undefined;
  return waiting.length === 0;
}
export const later = (browser: Browser) => { for (let i = 0; i < 2; i += 1) browser.open().ask(); };
