/** GET /instructions — plain-text agent guide (#3110). Text for every client, browsers included. */
import pkg from '../../../package.json' with { type: 'json' };
import { route } from '../route.ts';
import { instructionsText } from './text.ts';

export type InstructionsOptions = { version?: string; dir?: string };

export default route('GET /instructions', (app, path, options: InstructionsOptions = {}) => {
  const version = options.version ?? pkg.version;
  return app.get(path, ({ request }) => {
    const origin = new URL(request.url).origin;
    return new Response(instructionsText(origin, version, options.dir), {
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' },
    });
  }, { detail: { tags: ['meta'], summary: 'Plain-text guide for agents: how to connect, work, and join this hub' } });
});
