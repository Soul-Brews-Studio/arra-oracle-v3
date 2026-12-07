import { useEffect, useRef, useState } from 'react';
import {
  DndContext, KeyboardSensor, MeasuringStrategy, PointerSensor, closestCenter, pointerWithin, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { PageHeader, PageShell, askConfirm, askText, loadSections } from '@ui-oracle/shared-ui';
import { API_BASE } from '../api/oracle';
import { MenuLegend } from '../components/menu/MenuLegend';
import { SectionBlock } from '../components/menu/SectionBlock';
import {
  KEY_RE, NAV_LIMITS, SECTION_ID, findRow, moveRow, patchRow, removeSection, toBody, type NavState, type RowSection,
} from '../components/menu/menu-draft';

/**
 * Menu editor (/menu): the Studio header as rows (Paper "09 /menu · Studio header as rows"). Every tab every plugin
 * gives, in its section, with the chip of the plugin that gives it. Drag rows within or across sections, drag
 * sections, rename in place, untick to keep a tab out of the header, add your own tabs and sections. The whole menu
 * is saved at once (POST /api/menu/nav); agents change the same menu with the MCP tools oracle_menu / oracle_menu_set,
 * and turn the plugins behind the tabs on or off with oracle_plugin_set (docs/design/everything-is-a-plugin.md).
 * The older route menu (GET /api/menu) is still served for the CLI and other apps; it never drew this header.
 */
const DROP = 'drop:';
const isSection = (id: string) => id.startsWith(SECTION_ID);
const BTN = 'rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40';

/** A section only lands between sections; a row lands on a row first, else on the list of an open section. */
const collide: CollisionDetection = (args) => {
  const only = (keep: (id: string) => boolean) => ({ ...args, droppableContainers: args.droppableContainers.filter((c) => keep(String(c.id))) });
  if (isSection(String(args.active.id))) return closestCenter(only(isSection));
  const within = pointerWithin(only((id) => !isSection(id)));
  const rows = within.filter((c) => !String(c.id).startsWith(DROP));
  if (rows.length) return rows;
  return within.length ? within : closestCenter(only((id) => !isSection(id) && !id.startsWith(DROP)));
};

export function MenuEditor() {
  const [nav, setNav] = useState<NavState | null>(null);
  const [draft, setDraft] = useState<RowSection[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const before = useRef<RowSection[] | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const take = (state: NavState) => { setNav(state); setDraft(state.rows); };
  useEffect(() => {
    fetch(`${API_BASE}/menu/nav`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`menu ${res.status}`))))
      .then(take)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  function say(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2500);
  }

  async function send(body: unknown, done: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/menu/nav`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? `save ${res.status}`);
      take(json);
      await loadSections(true); // the header above redraws from what was saved
      say(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const dirty = nav !== null && JSON.stringify(toBody(draft)) !== JSON.stringify(toBody(nav.rows));
  const rowCount = draft.reduce((n, s) => n + s.rows.length, 0);
  const shownCount = draft.reduce((n, s) => n + s.rows.filter((r) => !r.hidden && r.on).length, 0);
  const fresh = draft.reduce((n, s) => n + s.rows.filter((r) => r.marks.includes('new')).length, 0);

  function moveTo(id: string, toKey: string) {
    const target = draft.find((s) => s.key === toKey);
    if (target && target.rows.length >= NAV_LIMITS.tabs) return say(`${target.label} is full: ${NAV_LIMITS.tabs} tabs at most`);
    setDraft((d) => moveRow(d, id, toKey));
  }

  async function addSection() {
    if (draft.length >= NAV_LIMITS.sections) return say(`${NAV_LIMITS.sections} sections at most`);
    const label = (await askText({ title: 'New section: its label in the header', placeholder: 'Research' }))?.trim();
    if (!label) return;
    let key = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    while (!KEY_RE.test(key) || draft.some((s) => s.key === key)) {
      const asked = await askText({ title: `A key for ${label}: a-z first, then a-z, 0-9 or -, not taken yet`, value: key });
      if (!asked) return;
      key = asked.trim();
    }
    setDraft((d) => {
      const at = d.findIndex((s) => s.key === 'settings');
      const next = [...d];
      next.splice(at < 0 ? d.length : at, 0, { key, label: label.slice(0, NAV_LIMITS.label), rows: [] });
      return next;
    });
    say(`${label} added: drag tabs into it, or add one`);
  }

  async function dropSection(key: string) {
    const section = draft.find((s) => s.key === key);
    const own = section?.rows.filter((r) => !r.plugin).length ?? 0;
    if (own && !(await askConfirm({ title: `Remove ${section!.label}? Its ${own} own tab${own === 1 ? '' : 's'} go with it; plugin tabs go back to their sections.`, confirm: 'Remove', danger: true }))) return;
    setDraft((d) => removeSection(d, key));
  }

  function onDragOver({ active, over }: DragOverEvent) {
    const id = String(active.id);
    if (!over || isSection(id)) return;
    const overId = String(over.id);
    const from = findRow(draft, id);
    const onRow = findRow(draft, overId);
    const toKey = overId.startsWith(DROP) ? overId.slice(DROP.length) : onRow ? draft[onRow.si].key : null;
    if (!from || !toKey || draft[from.si].key === toKey) return;
    if ((draft.find((s) => s.key === toKey)?.rows.length ?? 0) >= NAV_LIMITS.tabs) return;
    setDraft((d) => moveRow(d, id, toKey, onRow ? overId : undefined));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    before.current = null;
    if (!over || active.id === over.id) return;
    const id = String(active.id);
    const overId = String(over.id);
    setDraft((d) => {
      if (isSection(id)) {
        const from = d.findIndex((s) => SECTION_ID + s.key === id);
        const to = d.findIndex((s) => SECTION_ID + s.key === overId);
        return from < 0 || to < 0 ? d : arrayMove(d, from, to);
      }
      const a = findRow(d, id);
      const b = findRow(d, overId);
      if (!a || !b || a.si !== b.si) return d;
      return d.map((s, si) => (si === a.si ? { ...s, rows: arrayMove(s.rows, a.ri, b.ri) } : s));
    });
  }

  const status = !nav ? null
    : dirty ? { text: 'not saved', cls: 'border-[#FBBF24]/40 text-[#FCD34D]' }
    : nav.source === 'custom' ? { text: `saved${nav.updatedAt ? ` ${new Date(nav.updatedAt).toLocaleString()}` : ''}`, cls: 'border-accent/40 text-accent' }
    : { text: 'default: every plugin’s own layout', cls: 'border-border text-text-secondary' };

  return (
    <PageShell width="wide">
      <PageHeader
        title="Menu editor"
        subtitle={<>The Studio header, one row per tab. Drag <span className="font-mono">⋮⋮</span> to move a tab or a section, untick to keep a tab out of the header. Agents change the same menu with <code>oracle_menu_set</code>.</>}
      />
      <div className="sticky top-0 z-20 -mx-2 mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-bg-primary/90 px-2 py-2 backdrop-blur">
        {status && <span className={`rounded border px-2 py-0.5 text-[11px] ${status.cls}`}>{status.text}</span>}
        <span className="text-xs text-text-secondary">{shownCount} of {rowCount} tabs in the header{fresh ? ` · ${fresh} new` : ''}</span>
        <span className="grow" />
        <button type="button" disabled={busy || !nav || (nav.source === 'default' && !dirty)} className={`${BTN} border-border text-text-secondary hover:text-text-primary`}
          onClick={async () => { if (await askConfirm({ title: 'Undo every change and go back to each plugin’s own layout?', confirm: 'Reset all' })) void send({ reset: true }, 'Back to the plugins’ layout'); }}>
          Reset all changes
        </button>
        <button type="button" disabled={busy || !dirty} onClick={() => nav && setDraft(nav.rows)} className={`${BTN} border-border text-text-secondary hover:text-text-primary`}>Discard</button>
        <button type="button" disabled={busy || !dirty} onClick={() => void send(toBody(draft), 'Header saved')} className={`${BTN} border-accent/40 bg-accent/20 font-medium text-accent hover:bg-accent/30`}>Save</button>
      </div>
      <div className="mb-4"><MenuLegend /></div>
      {nav?.warning && <p className="mb-3 text-xs text-amber-300">{nav.warning}</p>}
      {error && <p role="alert" className="mb-3 text-sm text-red-400">{error}</p>}
      {!nav && !error && <p className="text-sm text-text-secondary">Loading…</p>}
      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={() => { before.current = draft; }}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => { if (before.current) setDraft(before.current); before.current = null; }}
      >
        <SortableContext items={draft.map((s) => SECTION_ID + s.key)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-3">
            {draft.map((section, si) => (
              <SectionBlock
                key={section.key}
                section={section}
                index={si}
                sections={draft}
                onChange={(next) => setDraft((d) => d.map((s) => (s.key === section.key ? next : s)))}
                onPatchRow={(id, patch) => setDraft((d) => patchRow(d, id, patch))}
                onMoveRow={moveTo}
                onRemove={() => void dropSection(section.key)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {nav && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" disabled={draft.length >= NAV_LIMITS.sections} onClick={() => void addSection()}
            className="rounded-lg border border-dashed border-border px-3 py-2 text-[13px] text-text-secondary hover:border-accent/50 hover:text-accent disabled:opacity-40">
            + Add section
          </button>
          <span className="text-xs text-text-muted">{draft.length} of {NAV_LIMITS.sections} sections · up to {NAV_LIMITS.tabs} tabs each · an empty section is not saved</span>
        </div>
      )}
      {toast && <div role="status" className="fixed bottom-6 right-6 rounded-lg border border-accent/40 bg-bg-elevated px-4 py-2 text-sm shadow-lg">{toast}</div>}
    </PageShell>
  );
}
