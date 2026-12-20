import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { apiUrl } from '../../host';
import { getSpace, getTenant, onSpaceChange, setSpace, setTenant } from '../../space';
import { labelOf, useT } from '../../i18n';

/** A stable colour per organisation (from its id, not its place in the list) and its initials. */
const HUES = [210, 340, 150, 35, 270, 190, 10, 95];
const hueOf = (id: string) => HUES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
const initials = (label: string) => label.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
function OrgBadge({ id, label }: { id: string; label: string }) {
  const h = hueOf(id);
  return (
    <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold"
      style={{ background: `hsl(${h} 45% 22%)`, color: `hsl(${h} 70% 78%)`, border: `1px solid hsl(${h} 40% 34%)` }}>{initials(label)}</span>
  );
}

interface SpaceInfo { id: string; label: string; docs: number; role: 'self' | 'owner' | 'joined' | 'oracle'; expired?: boolean }

/**
 * Header space picker (#3110): a button + list, not the browser's select (Nat: "drop down is not
 * cool"). All spaces · This machine · each hub, with its role and note count. Keyboard: Enter or
 * Space opens, arrows move, Enter picks, Escape closes. Shown whenever /api/arra/spaces answers (the
 * owner's machine) or another oracle is hosted here. With one space it is a plain read-only chip, so
 * every page still says where its data comes from (Nat 2026-12-06: "แสดงตลอด").
 */
export function SpaceSwitcher() {
  const t = useT();
  const role = { self: t('space.role.self'), owner: t('space.role.owner'), joined: t('space.role.joined'), oracle: t('space.role.oracle') };
  const [spaces, setSpaces] = useState<SpaceInfo[] | null>(null);
  const [space, setLocal] = useState(getSpace);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => onSpaceChange(setLocal), []);
  const [oracles, setOracles] = useState<SpaceInfo[]>([]);
  useEffect(() => {
    fetch(apiUrl('/api/v1/arra/spaces'), { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).then((b) => setSpaces(b?.spaces ?? null)).catch(() => setSpaces(null));
    // Tenants = other oracles hosted by this arra; count each one's documents as that tenant.
    fetch(apiUrl('/api/v1/tenants'), { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (b) => {
        // a tenant's display name (e.g. "Nonsense Matters") when it has one, else its id (Nat 2026-12-20: org spaces)
        const list: Array<{ id: string; name: string }> = (b?.tenants ?? []).map((t: { id: string; name?: string }) => ({ id: t.id, name: t.name?.trim() || t.id })).filter((t: { id: string }) => t.id !== 'default');
        const rows = await Promise.all(list.map(async ({ id, name }) => {
          const st = await fetch(apiUrl('/api/v1/stats'), { headers: { accept: 'application/json', 'X-Oracle-Tenant': id } }).then((r) => r.json()).catch(() => null);
          return { id: `tenant:${id}`, label: name, docs: Number(st?.total ?? st?.data?.total ?? 0), role: 'oracle' as const };
        }));
        setOracles(rows);
      }).catch(() => setOracles([]));
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!spaces && oracles.length === 0) return null;
  const chip = 'flex max-w-[220px] items-center gap-2 rounded-md border border-border bg-bg-card px-2.5 py-1 text-[12px] text-text-primary';
  if ((spaces?.length ?? 0) < 2 && oracles.length === 0) {
    const only = labelOf('space.name', spaces?.[0]?.label ?? 'This machine', t);
    return (
      <div className={`${chip} font-sans`} role="status" aria-label={t('space.current', { space: only })} title={t('space.only')}>
        <span className="text-text-secondary">{t('space.label')}</span>
        <span className="truncate font-medium">{only}</span>
      </div>
    );
  }

  const own = (spaces ?? []).map((s) => ({ ...s, label: labelOf('space.name', s.label, t) }));
  const options = [{ id: 'all', label: t('space.all'), docs: own.reduce((s, x) => s + x.docs, 0), role: null as SpaceInfo['role'] | null, expired: false }, ...own, ...oracles];
  const tenant = getTenant();
  const current = options.find((o) => o.id === (tenant ? `tenant:${tenant}` : space)) ?? options[0];
  // Pages load their data once on mount: reload so every list and search re-runs in the new space.
  const pick = (id: string) => {
    setOpen(false);
    if (id === current.id) return;
    if (id.startsWith('tenant:')) { setTenant(id.slice(7)); setSpace('all'); } else { setTenant(''); setSpace(id); }
    window.location.reload();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!open && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) { e.preventDefault(); setCursor(Math.max(0, options.indexOf(current))); setOpen(true); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(options.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); pick(options[cursor].id); }
  };

  return (
    <div ref={root} className="relative font-sans" onKeyDown={onKey}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('space.current', { space: current.label })}
        onClick={() => { setCursor(Math.max(0, options.indexOf(current))); setOpen((o) => !o); }}
        className={`${chip} cursor-pointer transition-colors hover:border-border-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent`}
      >
        {current.role === 'oracle' ? <OrgBadge id={current.id} label={current.label} /> : <span className="text-text-secondary">{t('space.label')}</span>}
        <span className="truncate font-medium">{current.label}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 text-text-secondary transition-transform duration-150 ${open ? 'rotate-180' : ''}`}><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <ul role="listbox" aria-label={t('space.list')} className="absolute left-0 top-[calc(100%+6px)] z-[60] min-w-[300px] max-w-[360px] overflow-hidden rounded-lg border border-border bg-bg-card p-1 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
          {options.map((o, i) => {
            const selected = o.id === current.id;
            const firstOracle = o.role === 'oracle' && options[i - 1]?.role !== 'oracle';
            return (<>
              {firstOracle && <li role="presentation" className="mt-1 border-t border-border px-2.5 pb-1 pt-2 text-[11px] uppercase tracking-wide text-text-secondary">{t('space.oracles')}</li>}
              <li
                key={o.id}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(o.id)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-[13px] ${i === cursor ? 'bg-white/[0.05]' : ''} ${selected ? 'text-accent' : 'text-text-primary'}`}
              >
                <span className="w-3 shrink-0 text-accent">{selected ? '✓' : ''}</span>
                {o.role === 'oracle' && <OrgBadge id={o.id} label={o.label} />}
                <span className="min-w-0 flex-1 truncate" title={o.label}>{o.label}</span>
                {(o.role === 'owner' || o.role === 'joined') && <span className="shrink-0 rounded border border-border px-1.5 text-[11px] text-text-secondary">{o.expired ? t('space.expired') : role[o.role]}</span>}
                <span className="shrink-0 whitespace-nowrap text-right text-[11px] text-text-secondary">{o.docs === 1 ? t('space.notes_one', { n: '1' }) : t('space.notes', { n: o.docs.toLocaleString() })}</span>
              </li>
            </>);
          })}
        </ul>
      )}
    </div>
  );
}
