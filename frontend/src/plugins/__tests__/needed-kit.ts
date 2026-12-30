/** Shared by the needed-* tests (#3164): the server's refusal to switch off a plugin others need, and a dialog stand-in. */
import type { Ask } from '../needed';
import type { Call, Reply } from './deps-kit';

/** POST /api/plugins/catalog/:name as src/routes/plugins/catalog-set.ts answers while plugins that are on need it. */
export const refusal = (name: string, dependents: string[]): Reply => ({
  status: 409,
  json: { error: `${name} is needed by ${dependents.join(', ')}: turning it off would degrade them (send force: true to do it anyway)`, dependents },
});

/** The server of #3162: a switch-off of a needed plugin is refused unless the request says force: true. */
export const needing = (name: string, dependents: string[]) => (call: Call): Reply | undefined => {
  if (call.method !== 'POST' || call.path !== `/api/plugins/catalog/${name}`) return undefined;
  return (call.body as { force?: unknown }).force === true ? { json: { ok: true, alsoOff: dependents, alsoOn: [], reloaded: true } } : refusal(name, dependents);
};

/** Stands in for the kit's askConfirm: records every dialog it was asked to open and presses `press` (true = the danger button). */
export function dialog(press: boolean): { opened: Array<Parameters<Ask>[0]>; ask: Ask } {
  const opened: Array<Parameters<Ask>[0]> = [];
  return { opened, ask: async (options) => { opened.push(options); return press; } };
}

export const posts = (calls: Call[]): Call[] => calls.filter((call) => call.method === 'POST');
