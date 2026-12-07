import { useEffect, useState } from 'react';
import { askConfirm, loadSections, type Section } from '@ui-oracle/shared-ui';
import { API_BASE } from '../../api/oracle';

/**
 * The Studio header's menu, edited where it lives (GET/POST /api/menu/nav, 2026-12-07). The list under this panel is
 * the older route menu (GET /api/menu), which never drew the Studio header: that is why Ask showed on its own there
 * while the header kept it under Search. Agents change this same menu with the MCP tools oracle_menu / oracle_menu_set.
 * Rename, reorder, and move tabs here; adding pages is the MCP tool's job (it takes the whole menu).
 */

interface NavState { sections: Section[]; source: 'default' | 'custom'; updatedAt: number | null; warning?: string }

const BTN = 'rounded-md border border-border px-1.5 py-0.5 text-xs text-text-secondary hover:text-accent hover:border-accent/50 disabled:opacity-30 disabled:hover:text-text-secondary disabled:hover:border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const INPUT = 'rounded-md border border-border bg-bg-card px-2 py-1 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-accent';

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function HeaderMenuPanel({ showToast }: { showToast: (msg: string) => void }) {
  const [nav, setNav] = useState<NavState | null>(null);
  const [draft, setDraft] = useState<Section[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function take(state: NavState) {
    setNav(state);
    setDraft(state.sections);
  }

  useEffect(() => {
    fetch(`${API_BASE}/menu/nav`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`menu ${res.status}`))))
      .then(take)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function send(body: unknown, done: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/menu/nav`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? `save ${res.status}`);
      take(json);
      await loadSections(true); // the header above redraws now, and caches the new menu
      showToast(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const editSection = (si: number, patch: Partial<Section>) => setDraft((d) => d.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  const editTabs = (si: number, tabs: Section['tabs']) => editSection(si, { tabs });
  function moveTab(si: number, ti: number, toKey: string) {
    setDraft((d) => {
      const tab = d[si].tabs[ti];
      return d.map((s, i) => (i === si ? { ...s, tabs: s.tabs.filter((_, j) => j !== ti) } : s.key === toKey ? { ...s, tabs: [...s.tabs, tab] } : s));
    });
  }

  const dirty = nav !== null && JSON.stringify(draft) !== JSON.stringify(nav.sections);

  return (
    <section aria-labelledby="header-menu-title" className="mb-8 rounded-xl border border-border bg-bg-elevated/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="header-menu-title" className="text-sm font-semibold uppercase tracking-wide text-text-secondary">Studio header</h2>
        {nav && (
          <span className="rounded border border-border px-2 py-0.5 text-[11px] text-text-secondary">
            {nav.source === 'custom' ? `saved${nav.updatedAt ? ` ${new Date(nav.updatedAt).toLocaleString()}` : ''}` : 'default'}
          </span>
        )}
        <span className="grow" />
        <button
          type="button"
          disabled={busy || !nav || (nav.source === 'default' && !dirty)}
          onClick={async () => { if (await askConfirm({ title: 'Go back to the default header menu?', confirm: 'Reset' })) void send({ reset: true }, 'Header menu reset'); }}
          className="rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary disabled:opacity-40"
        >
          Reset to default
        </button>
        <button
          type="button"
          disabled={busy || !dirty}
          onClick={() => void send({ sections: draft }, 'Header menu saved')}
          className="rounded-lg border border-accent/40 bg-accent/20 px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent/30 disabled:opacity-40"
        >
          Save
        </button>
      </div>
      <p className="text-xs text-text-secondary">
        The sections in the top bar and the tabs under each. Agents change the same menu with the MCP tools <code>oracle_menu</code> and <code>oracle_menu_set</code>, which can also add pages.
      </p>
      {nav?.warning && <p className="text-xs text-amber-300">{nav.warning}</p>}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {!nav && !error && <p className="text-sm text-text-secondary">Loading…</p>}
      <ol className="space-y-2">
        {draft.map((s, si) => (
          <li key={s.key} className="rounded-lg border border-border/60 bg-bg-card/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label={`Section ${si + 1} label`} value={s.label} maxLength={40} onChange={(e) => editSection(si, { label: e.target.value })} className={`${INPUT} w-40`} />
              <code className="text-xs text-text-secondary">{s.key}</code>
              <span className="grow" />
              <button type="button" aria-label={`Move ${s.label} up`} disabled={si === 0} onClick={() => setDraft((d) => move(d, si, si - 1))} className={BTN}>↑</button>
              <button type="button" aria-label={`Move ${s.label} down`} disabled={si === draft.length - 1} onClick={() => setDraft((d) => move(d, si, si + 1))} className={BTN}>↓</button>
            </div>
            <ul className="mt-2 flex flex-wrap gap-2">
              {s.tabs.map((t, ti) => (
                <li key={`${ti}:${t.path}`} className="flex items-center gap-1.5 rounded-md border border-border bg-bg-card px-2 py-1">
                  <input aria-label={`${s.label} tab ${ti + 1} label`} value={t.label} maxLength={40} onChange={(e) => editTabs(si, s.tabs.map((x, j) => (j === ti ? { ...x, label: e.target.value } : x)))} style={{ width: `${Math.min(40, Math.max(6, t.label.length + 2))}ch` }} className="bg-transparent text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-accent" />
                  <code className="text-[11px] text-text-secondary">{t.path}</code>
                  <button type="button" aria-label={`Move ${t.label} left`} disabled={ti === 0} onClick={() => editTabs(si, move(s.tabs, ti, ti - 1))} className={BTN}>←</button>
                  <button type="button" aria-label={`Move ${t.label} right`} disabled={ti === s.tabs.length - 1} onClick={() => editTabs(si, move(s.tabs, ti, ti + 1))} className={BTN}>→</button>
                  <select aria-label={`Section for ${t.label}`} value={s.key} disabled={s.tabs.length === 1} onChange={(e) => moveTab(si, ti, e.target.value)} className="rounded-md border border-border bg-bg-card px-1 py-0.5 text-xs text-text-secondary disabled:opacity-40">
                    {draft.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                  <button type="button" aria-label={`Remove ${t.label}`} disabled={s.tabs.length === 1} onClick={() => editTabs(si, s.tabs.filter((_, j) => j !== ti))} className={BTN}>×</button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
