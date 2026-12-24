/**
 * One browser with several tabs for the storage tests: a page load runs a whole bundle of host.ts and space.ts with a window
 * of its own, over the storage all tabs share. A test may add another build of the two modules (`addBuild`).
 */
import { join } from 'node:path';

export const HOME = 'http://localhost:47778';
export const B = 'http://b.example:47778';
export const C = 'http://c.example:47778';
type Studio = typeof import('../host') & typeof import('../space');
type Op = 'getItem' | 'setItem' | 'removeItem';
/** What a storage call does instead of its work: `throw`, `skip` (does nothing, a read finds nothing), or undefined for its work. */
export type Fault = (n: number, op: Op, key: string) => 'throw' | 'skip' | undefined | void;
export interface Sent { build: string; to: string; token: string | null; tenant: string | null; space: string | null }
/** `again`: the same tab loads the page once more. */
export interface Tab { studio: Studio; reloads: number; href: string; ask: () => void; again: () => Tab }

export async function bundle(entry: string): Promise<string> {
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, entry)], format: 'iife', target: 'browser' });
  return (await built.outputs[0]!.text()).replaceAll('import.meta', '({})');
}
const CODE: Record<string, string> = { now: await bundle('studio-now.ts') };
export const addBuild = async (name: string, entry: string): Promise<void> => { CODE[name] = await bundle(entry); };
/** The names Studio puts in order. */
export const LIST = 'oracle-studio-host-recent';

export class Browser {
  store = new Map<string, string>();
  sent: Sent[] = [];
  calls = 0;
  fault: Fault = () => undefined;
  private hearing: Array<(e: { key: string | null }) => void> = [];
  /** How many characters fit, names included. */
  room = Infinity;
  /** This browser refuses the storage of a single tab. */
  tabStoreBlocked = false;

  constructor(before: Record<string, string> = {}) { for (const [k, v] of Object.entries(before)) this.store.set(k, v); }

  private call<T>(op: Op, key: string, work: () => T): T | null {
    this.calls += 1;
    const wrong = this.fault(this.calls, op, key);
    if (wrong === 'throw') throw new Error(`refused: ${op} ${key}`);
    return wrong === 'skip' ? null : work();
  }

  private keep(key: string, value: string): void {
    const others = [...this.store].reduce((sum, [k, v]) => sum + (k === key ? 0 : k.length + v.length), 0);
    if (others + key.length + value.length > this.room) throw new Error('QuotaExceededError');
    this.store.set(key, value);
  }

  /** The person clears this site's storage; every open tab hears of it. */
  clear(): void {
    this.store.clear();
    for (const hear of this.hearing) hear({ key: null });
  }

  /** One page load, in a new tab unless `own` is what one has kept for itself. */
  open(build = 'now', href = `${HOME}/`, own = new Map<string, string>()): Tab {
    const u = new URL(href);
    const mine = () => { if (this.tabStoreBlocked) throw new Error('refused: sessionStorage'); return own; };
    const sessionStorage = {
      getItem: (k: string) => mine().get(k) ?? null, setItem: (k: string, v: string) => { mine().set(k, v); }, removeItem: (k: string) => { mine().delete(k); },
    };
    const { store } = this;
    const localStorage = {
      getItem: (k: string) => this.call('getItem', k, () => this.store.get(k) ?? null),
      setItem: (k: string, v: string) => { this.call('setItem', k, () => this.keep(k, v)); },
      removeItem: (k: string) => { this.call('removeItem', k, () => this.store.delete(k)); },
      get length() { return store.size; },
      key: (i: number) => [...store.keys()][i] ?? null,
    };
    const tab = { reloads: 0, href, again: () => this.open(build, tab.href, own) } as Tab;
    const window = {
      location: { origin: u.origin, hostname: u.hostname, port: u.port, protocol: u.protocol, host: u.host, search: u.search, href, reload: () => { tab.reloads += 1; }, replace: () => {} },
      history: { state: null, replaceState: (_: unknown, _title: string, next: string) => { tab.href = next; } },
      addEventListener: (type: string, hear: (e: { key: string | null }) => void) => { if (type === 'storage') this.hearing.push(hear); },
      removeEventListener: () => {}, dispatchEvent: () => true,
      fetch: async (input: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        const to = new URL(input, href);
        this.sent.push({ build, to: to.origin, token: headers.get('X-Oracle-Tenant-Token'), tenant: headers.get('X-Oracle-Tenant'), space: to.searchParams.get('space') });
        return new Response('{}');
      },
      studio: undefined as unknown as Studio,
    };
    new Function('window', 'localStorage', 'sessionStorage', CODE[build]!)(window, localStorage, sessionStorage);
    tab.studio = window.studio;
    // What a page does: a list from the chosen server with the chosen space, one by path, and one from each server by name.
    tab.ask = () => {
      const { apiUrl, spaceParam } = tab.studio;
      for (const url of [`${apiUrl('/api/list')}?q=tea${spaceParam()}`, '/api/stats', `${HOME}/api/stats`, `${B}/api/stats`]) void window.fetch(url);
    };
    return tab;
  }

  /** Every value a request of this Studio carried, with the server that got it. */
  carried(build = 'now'): string[] {
    const all = this.sent.filter((r) => r.build === build).flatMap((r) => [r.token, r.tenant, r.space].filter(Boolean).map((v) => `${v} -> ${r.to}`));
    return [...new Set(all)].sort();
  }
}

/** Names without a server in them: `who` tells whose values they are. */
export const plain = (who: string, address?: string): Record<string, string> => ({
  'arra-tenant-token': `${who}-token`, 'arra-tenant': `${who}-tenant`, 'arra-space': `hub:${who}-space`, ...(address ? { 'oracle-studio-host': address } : {}),
});
export const HOME_GETS = ['home-tenant', 'home-token', 'hub:home-space'].map((v) => `${v} -> ${HOME}`);
