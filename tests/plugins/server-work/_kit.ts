/** What a fixture plugin saw: it writes `[what, space]` here ('none' = no space), and the test reads it. */
const KEY = Symbol.for('arra.tests.server-work');
const scope = globalThis as unknown as Record<symbol, Array<[string, string]> | undefined>;
export const seen = (): Array<[string, string]> => (scope[KEY] ??= []);
export const spacesOf = (what: string): string[] => seen().filter(([name]) => name === what).map(([, space]) => space);

/** For a plugin's index.ts: `note(what, host)`. */
export const NOTE = "const note = (what, host) => (globalThis[Symbol.for('arra.tests.server-work')] ??= []).push([what, host.tenant.current() ?? 'none']);\n";
export const HOST = { needs: ['tenant', 'events', 'health'] };

export async function until(ready: () => boolean): Promise<void> {
  for (let i = 0; i < 400 && !ready(); i += 1) await Bun.sleep(5);
}
