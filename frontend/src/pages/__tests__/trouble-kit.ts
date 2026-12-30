/**
 * For the tests of a page whose reads fail: every /api path answers 503 "made-up trouble" unless `answers` has it; `asked` lists the paths.
 * Import it FIRST: it brings the browser stand-ins (mode-kit) and the small DOM (dom-kit) in the order they need.
 */
import { draw } from '../../components/__tests__/mode-kit';
import { mount } from '../../components/__tests__/dom-kit';
import { afterEach, beforeEach } from 'bun:test';

export { draw, mount };

export const answers: Record<string, () => Response | Promise<Response>> = {};
export const asked: string[] = [];
export const trouble = () => Response.json({ success: false, error: 'made-up trouble' }, { status: 503 });

const real = globalThis.fetch;
beforeEach(() => {
  asked.length = 0;
  for (const path of Object.keys(answers)) delete answers[path];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input), 'http://localhost:47778').pathname.replace('/api/v1/', '/api/');
    asked.push(path);
    return (answers[path] ?? trouble)();
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = real; });
