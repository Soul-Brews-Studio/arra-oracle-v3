import { useEffect, useMemo, useState } from 'react';
import { PageHeader, PageShell, UI, askConfirm, useT } from '@ui-oracle/shared-ui';
import { announceTiersChanged, tiersClient, type Tier, type TierCounts, type TiersClient, type TiersPayload } from '../../api/tiers';
import { Failed } from '../../components/Failed';
import { applyDraft, badTool, dropRow, needsResort, newRow, nudge, patchRow, problemOf, relabel, setEnabled, settle, toPayload, toRows, type Row } from './editorModel';
import { LockedRows } from './LockedRows';
import { ResortBar } from './ResortBar';
import { TierDrawer } from './TierDrawer';
import { TierList } from './TierList';
import { TierSimpleRow } from './TierSimpleRow';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

interface Draft { row: Row; isNew: boolean }

/**
 * Settings › Memory tiers (Paper "4 · Memory tiers · simple"): the ladder as plain rows, one line each. Advanced fields
 * live in the edit drawer. A switch, a reorder or a drawer Save writes the whole list with PUT /api/tiers.
 */
export function TierEditor({ client = tiersClient }: { client?: TiersClient }) {
  const t = useT();
  const [saved, setSaved] = useState<TiersPayload | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [locked, setLocked] = useState<Tier[]>([]);
  const [supersededOn, setSupersededOn] = useState(true);
  const [humanMove, setHumanMove] = useState(false);
  const [counts, setCounts] = useState<TierCounts | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showOff, setShowOff] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [resort, setResort] = useState(false);

  function adopt(payload: TiersPayload) {
    setSaved(payload);
    setRows(toRows(payload.tiers.filter((tier) => !tier.locked)));
    setLocked(payload.tiers.filter((tier) => tier.locked));
    setSupersededOn(payload.views.superseded.enabled);
    setHumanMove(payload.humanMove);
  }

  function load() {
    setLoading(true);
    const list = client.tiers().then((payload) => { adopt(payload); setError(''); }).catch((cause) => setError(messageOf(cause))).finally(() => setLoading(false));
    client.counts().then(setCounts, () => {});
    return list;
  }
  useEffect(() => { void load(); }, [client]);

  /** Write the whole list; on failure the page goes back to what the server has. */
  async function persist(next: { rows: Row[]; locked?: Tier[]; supersededOn?: boolean; humanMove?: boolean }): Promise<boolean> {
    const nextLocked = next.locked ?? locked;
    const nextSuperseded = next.supersededOn ?? supersededOn;
    const nextHuman = next.humanMove ?? humanMove;
    setBusy(true);
    setError('');
    try {
      await client.saveTiers(toPayload(next.rows, nextLocked), { superseded: { enabled: nextSuperseded } }, nextHuman);
      const fresh = await client.tiers();
      setResort(saved !== null && needsResort(saved, fresh));
      adopt(fresh);
      announceTiersChanged();
      return true;
    } catch (cause) {
      if (saved) adopt(saved); // a refused switch or reorder goes back to what the server has
      setError(messageOf(cause));
      return false;
    } finally { setBusy(false); }
  }

  const reorder = (list: Row[]) => { const next = settle(list); setRows(next); void persist({ rows: next }); };
  const drop = (to: string) => { if (dragging && dragging !== to) reorder(dropRow(rows, dragging, to)); setDragging(null); setOver(null); };

  const problem = useMemo(() => {
    if (!draft) return null;
    const others = rows.filter((row) => row.id !== draft.row.id);
    const found = problemOf([...others, draft.row], locked);
    if (found && found.id === draft.row.id) return found.why;
    return badTool(draft.row.tier.tool, saved?.tiers.find((tier) => tier.key === draft.row.tier.key)?.tool) ? 'tool' : null;
  }, [draft, rows, locked, saved]);

  const editDraft = (patch: Partial<Tier>, label?: string) => setDraft((d) => {
    if (!d) return d;
    const row = label === undefined ? patchRow([d.row], d.row.id, patch)[0] : relabel([{ ...d.row, saved: !d.isNew }], d.row.id, label)[0];
    return { ...d, row: { ...row, saved: d.row.saved } };
  });

  async function saveDraft() {
    if (!draft) return;
    setTried(true);
    if (problem) return;
    const next = applyDraft(rows, draft.row);
    if (await persist({ rows: next })) { setDraft(null); setTried(false); }
  }

  async function removeDraft() {
    if (!draft) return;
    const name = draft.row.tier.label || draft.row.tier.key;
    if (!(await askConfirm({ title: t('tiers.editor.deleteTitle', { tier: name }), body: t('tiers.editor.deleteBody'), confirm: t('tiers.editor.deleteConfirm'), danger: true }))) return;
    if (await persist({ rows: rows.filter((row) => row.id !== draft.row.id) })) setDraft(null);
  }

  const renderRow = (row: Row) => (
    <TierSimpleRow key={row.id} tier={row.tier} count={counts?.counts[row.tier.key]}
      onEdit={() => { setTried(false); setError(''); setDraft({ row, isNew: false }); }}
      onEnabled={(on) => reorder(setEnabled(rows, row.id, on))}
      onNudge={(by) => reorder(nudge(rows, row.id, by))}
      drag={{ start: () => setDragging(row.id), over: (event) => { event.preventDefault(); setOver(row.id); }, drop: () => drop(row.id), end: () => { setDragging(null); setOver(null); }, target: over === row.id && dragging !== row.id }} />
  );

  const changeLocked = (key: string, enabled: boolean) => { const next = locked.map((tier) => (tier.key === key ? { ...tier, enabled } : tier)); setLocked(next); void persist({ rows, locked: next }); };

  return (
    <PageShell width="wide">
      <PageHeader title={t('tiers.editor.title')} subtitle={t('tiers.simple.subtitle')}
        actions={saved && <button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => { setTried(false); setError(''); setDraft({ row: newRow(rows), isNew: true }); }}>{t('tiers.editor.add')}</button>} />
      {resort && <ResortBar client={client} labels={Object.fromEntries([...rows.map((r) => r.tier), ...locked].map((tier) => [tier.key, tier.label]))} onClose={() => setResort(false)} />}
      {saved && error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {/* A list nobody could read is not an empty one: a save from here writes the whole list, so without it there is nothing to press. */}
      {!saved && error ? <Failed title={t('state.loadFailed', { name: t('tiers.editor.title') })} error={error} onRetry={load} /> : loading ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div> : (
        <>
          <TierList rows={rows} showOff={showOff} onToggleOff={() => setShowOff((v) => !v)} renderRow={renderRow} />
          <LockedRows locked={locked} supersededOn={supersededOn} counts={counts} onEnabled={changeLocked}
            onSuperseded={(value) => { setSupersededOn(value); void persist({ rows, supersededOn: value }); }} />
          <p className="mt-3 text-sm text-text-muted">{t('tiers.simple.lockedNote')}</p>
          <label className="mt-6 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-bg-card px-4 py-3">
            <span className="text-sm text-text-primary">{t('tiers.simple.humanMove')}</span>
            <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={humanMove} disabled={busy} onChange={(event) => { setHumanMove(event.currentTarget.checked); void persist({ rows, humanMove: event.currentTarget.checked }); }} />
          </label>
        </>
      )}
      {draft && <TierDrawer tier={draft.row.tier} isNew={draft.isNew} problem={tried ? problem : null} error={error} busy={busy} onChange={editDraft} onSave={() => void saveDraft()} onDelete={() => void removeDraft()} onClose={() => setDraft(null)} />}
    </PageShell>
  );
}
