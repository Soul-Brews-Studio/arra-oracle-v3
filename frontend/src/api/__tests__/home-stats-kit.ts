// Fake backend for the home totals: a default space and two hosted organisations, each with its own counts.
import '../../components/__tests__/mode-kit';

const BY: Record<string, { total: number; by_type: Record<string, number> }> = {
  '': { total: 100, by_type: { learning: 60, retro: 30, principle: 10 } },
  acme: { total: 1000, by_type: { learning: 600, retro: 300, principle: 100 } },
  blue: { total: 20000, by_type: { learning: 12000, retro: 6000, principle: 2000 } },
};

export const calls: string[] = [];

export function fakeBackend(): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const tenant = new Headers(init?.headers).get('X-Oracle-Tenant') ?? '';
    calls.push(`${url}|${tenant}`);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/api/v1/tenants')) return json({ tenants: [{ id: 'default' }, { id: 'acme', name: 'Acme' }, { id: 'blue' }] });
    if (url.includes('/arra/spaces')) return json({ spaces: [{ id: 'self', label: 'This machine', docs: 100, role: 'self' }] });
    if (url.includes('/api/v1/stats')) return json(BY[tenant] ?? BY['']);
    if (url.includes('/stats')) return json(BY['']);
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
}
