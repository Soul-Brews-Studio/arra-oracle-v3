// The extension registry: who is on, off or failed, and why; hooks with spans and error containment;
// jobs started and stopped in one place. ORACLE_DISABLE_EXTENSION=thai-nlp,entity-backfill switches off by name; so does
// turning off the plugin an extension belongs to (src/catalog, read once when the registry is made: next start).
import { inNoSpace } from '../middleware/server-work.ts';
import { span } from '../telemetry/otel.ts';
import type { Extension, HookMap, HookName, Job, JobContext } from './define.ts';

type Env = Record<string, string | undefined>;
export type ExtensionState = { name: string; what: string; state: 'on' | 'off' | 'failed'; why?: string; hooks: string[]; jobs: string[]; routes: boolean };

/** Dependencies first; a missing or off dependency switches the dependent off with that reason. */
function ordered(list: Extension[]): Extension[] {
  const byName = new Map(list.map((e) => [e.name, e]));
  const out: Extension[] = [], seen = new Set<string>();
  const visit = (e: Extension, path: string[]) => {
    if (seen.has(e.name)) return;
    if (path.includes(e.name)) throw new Error(`extension dependency cycle: ${[...path, e.name].join(' -> ')}`);
    for (const d of e.depends ?? []) { const dep = byName.get(d); if (dep) visit(dep, [...path, e.name]); }
    seen.add(e.name); out.push(e);
  };
  for (const e of list) visit(e, []);
  return out;
}

export function createExtensionRegistry(list: Extension[], env: Env = process.env, log: Pick<Console, 'warn'> = console,
  pluginOff: (name: string) => string | undefined = () => undefined) {
  const asked = new Set((env.ORACLE_DISABLE_EXTENSION ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  const states = new Map<string, ExtensionState>();
  for (const e of ordered(list)) {
    const base = { name: e.name, what: e.what, hooks: Object.keys(e.hooks ?? {}), jobs: [] as string[], routes: false };
    const missing = (e.depends ?? []).find((d) => states.get(d)?.state !== 'on');
    const why = asked.has(e.name) ? 'ORACLE_DISABLE_EXTENSION'
      : missing ? `needs ${missing}, which is ${states.get(missing)?.state ?? 'missing'}` : pluginOff(e.name) ?? e.off?.(env);
    states.set(e.name, why ? { ...base, state: 'off', why } : { ...base, state: 'on' });
  }
  const on = () => ordered(list).filter((e) => states.get(e.name)!.state === 'on');
  const fail = (name: string, error: unknown) => {
    const why = error instanceof Error ? error.message : String(error);
    const s = states.get(name)!;
    if (s.state !== 'failed') log.warn(`Extension ${name} failed: ${why}`);
    states.set(name, { ...s, state: 'failed', why });
  };
  let running: Job[] = [];

  return {
    /** Every answer to a hook, in dependency order. A throwing extension is marked failed and skipped. */
    invoke<K extends HookName>(hook: K, ...args: Parameters<HookMap[K]>): ReturnType<HookMap[K]>[] {
      const answers: ReturnType<HookMap[K]>[] = [];
      for (const e of on()) {
        const fn = e.hooks?.[hook] as ((...a: unknown[]) => ReturnType<HookMap[K]>) | undefined;
        if (!fn) continue;
        try { answers.push(span(`hook.${hook}/${e.name}`, () => fn(...args))); } catch (error) { fail(e.name, error); }
      }
      return answers;
    },
    startJobs(ctx: JobContext): void {
      for (const e of on()) {
        try {
          const jobs = e.jobs?.(ctx) ?? [];
          for (const job of jobs) { inNoSpace(() => job.start()); running.push(job); }
          states.set(e.name, { ...states.get(e.name)!, jobs: jobs.map((j) => j.name) });
        } catch (error) { fail(e.name, error); }
      }
    },
    /** Route modules of every extension that is on, in dependency order. The factories come from the server
     *  (src/extensions/routes.ts), never from the definitions: see the note there. A name that is no extension throws. */
    routes(factories: Record<string, () => unknown[]>): unknown[] {
      const unknown = Object.keys(factories).filter((name) => !states.has(name));
      if (unknown.length) throw new Error(`route factories for unknown extensions: ${unknown.join(', ')}`);
      for (const name of Object.keys(factories)) states.set(name, { ...states.get(name)!, routes: true });
      const out: unknown[] = [];
      for (const e of on()) {
        const make = factories[e.name];
        if (make) try { out.push(...make()); } catch (error) { fail(e.name, error); }
      }
      return out;
    },
    stopJobs(): void {
      for (const job of running) { try { job.stop(); } catch (error) { log.warn(`Job ${job.name} did not stop: ${String(error)}`); } }
      running = [];
    },
    states: (): ExtensionState[] => ordered(list).map((e) => states.get(e.name)!),
    howTo: 'ORACLE_DISABLE_EXTENSION=<name>,<name> then restart',
  };
}
export type ExtensionRegistry = ReturnType<typeof createExtensionRegistry>;

/** Merge extension parts into the health answer one level deep: { entities: {a} } + { entities: {b} } =
 *  { entities: {a, b} }. What the core already says wins: an extension adds, it never overwrites. */
export function mergeSections<T extends Record<string, unknown>>(base: T, parts: Record<string, unknown>[]): T {
  const out: Record<string, unknown> = { ...base };
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  for (const part of parts) for (const [k, v] of Object.entries(part)) {
    const prev = out[k];
    if (prev === undefined) out[k] = v;
    else if (isObj(prev) && isObj(v)) out[k] = { ...prev, ...Object.fromEntries(Object.entries(v).filter(([key]) => !(key in prev))) };
  }
  return out as T;
}

/** One startup line, plus one per extension that is off or failed. */
export function logExtensions(registry: ExtensionRegistry, log: (line: string) => void = console.log): void {
  const s = registry.states(), on = s.filter((e) => e.state === 'on');
  log(`Extensions: ${on.length} on (${on.map((e) => e.name).join(', ')})${s.length > on.length ? `, ${s.length - on.length} not` : ''}`);
  for (const e of s) if (e.state !== 'on') log(`Extension ${e.name} ${e.state}: ${e.why}`);
}
