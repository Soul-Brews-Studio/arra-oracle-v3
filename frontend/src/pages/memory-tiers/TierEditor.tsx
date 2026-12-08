import { useEffect, useMemo, useState } from 'react';
import { PageHeader, PageShell, UI, askConfirm, useT } from '@ui-oracle/shared-ui';
import { announceTiersChanged, tiersClient, type Tier, type TiersClient, type TiersPayload } from '../../api/tiers';
import { dropRow, isDirty, needsResort, newRow, nudge, patchRow, problemOf, relabel, setEnabled, settle, toPayload, toRows, type Row } from './editorModel';
import { LockedRows } from './LockedRows';
import { ResortBar } from './ResortBar';
import { COLS, TierEditorRow } from './TierEditorRow';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Settings › Memory tiers (Paper T3): the ladder as editable rows. Saves the whole list with PUT /api/tiers. */
export function TierEditor({ client = tiersClient }: { client?: TiersClient }) {
  const t = useT();
  const [saved, setSaved] = useState<TiersPayload | null>(null);
  const [supersededOn, setSupersededOn] = useState(true);
  const [humanMove, setHumanMove] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [locked, setLocked] = useState<Tier[]>([]);
  const [error, setError] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'done'>('loading');
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [version, setVersion] = useState(0);
  const [resort, setResort] = useState(false);

  function adopt(payload: TiersPayload) {
    setSaved(payload);
    setVersion((n) => n + 1);
    setRows(toRows(payload.tiers.filter((tier) => !tier.locked)));
    setLocked(payload.tiers.filter((tier) => tier.locked));
    setSupersededOn(payload.views.superseded.enabled);
    setHumanMove(payload.humanMove);
  }

  useEffect(() => {
    client.tiers().then((payload) => { adopt(payload); setState('ready'); }, (cause) => { setError(messageOf(cause)); setState('ready'); });
  }, [client]);

  const problem = useMemo(() => problemOf(rows, locked), [rows, locked]);
  const dirty = isDirty(rows, locked, supersededOn, humanMove, saved);

  async function save() {
    setTried(true);
    if (problem) return;
    setState('saving');
    setError('');
    try {
      await client.saveTiers(toPayload(rows, locked), { superseded: { enabled: supersededOn } }, humanMove);
      const next = await client.tiers();
      const before = saved;
      adopt(next);
      setResort(before !== null && needsResort(before, next));
      setTried(false);
      setState('done');
      announceTiersChanged();
    } catch (cause) { setError(messageOf(cause)); setState('ready'); }
  }

  async function remove(row: Row) {
    if (row.saved && !(await askConfirm({ title: t('tiers.editor.deleteTitle', { tier: row.tier.label || row.tier.key }), body: t('tiers.editor.deleteBody'), confirm: t('tiers.editor.deleteConfirm'), danger: true }))) return;
    setRows((list) => list.filter((item) => item.id !== row.id));
  }

  const drop = (to: string) => {
    if (dragging && dragging !== to) edit((list) => dropRow(list, dragging, to));
    setDragging(null);
    setOver(null);
  };
  const edit = (next: (list: Row[]) => Row[]) => { setRows((list) => settle(next(list))); setState('ready'); };

  const renderRow = (row: Row) => (
    <TierEditorRow key={`${row.id}:${version}`} row={row} handlers={{
      onLabel: (label) => edit((list) => relabel(list, row.id, label)),
      onKey: (key) => edit((list) => patchRow(list, row.id, { key })),
      onColor: (color) => edit((list) => patchRow(list, row.id, { color })),
      onSearch: (search) => edit((list) => patchRow(list, row.id, { search })),
      onFade: (fade) => edit((list) => patchRow(list, row.id, { fade })),
      onFrom: (from) => edit((list) => patchRow(list, row.id, { from })),
      onAgentsOnly: (agents_only) => edit((list) => patchRow(list, row.id, { agents_only })),
      onShared: (shared) => edit((list) => patchRow(list, row.id, { shared })),
      onEnabled: (enabled) => edit((list) => setEnabled(list, row.id, enabled)),
      onDelete: () => void remove(row),
      onNudge: (by) => edit((list) => nudge(list, row.id, by)),
      drag: { start: () => setDragging(row.id), over: (event) => { event.preventDefault(); setOver(row.id); }, drop: () => drop(row.id), end: () => { setDragging(null); setOver(null); }, target: over === row.id && dragging !== row.id },
      invalid: tried && problem?.id === row.id ? problem.why : null,
    }} />
  );

  return (
    <PageShell width="wide">
      <PageHeader
        title={t('tiers.editor.title')}
        subtitle={t('tiers.editor.subtitle')}
        actions={(
          <>
            {dirty && <button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => saved && adopt(saved)}>{t('tiers.editor.discard')}</button>}
            <button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => edit((list) => [...list, newRow(list)])}>{t('tiers.editor.add')}</button>
            <button type="button" className={`${UI.btnPrimary} cursor-pointer`} disabled={!dirty || state === 'saving'} onClick={() => void save()}>
              {state === 'saving' ? t('tiers.editor.saving') : t('tiers.editor.save')}
            </button>
          </>
        )}
      />
      {resort && <ResortBar client={client} labels={Object.fromEntries([...rows.map((r) => r.tier), ...locked].map((tier) => [tier.key, tier.label]))} onClose={() => setResort(false)} />}
      <p aria-live="polite" className={state === 'done' && !dirty ? 'mb-4 text-sm text-success' : 'sr-only'}>{state === 'done' && !dirty ? t('tiers.editor.saved') : ''}</p>
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {tried && problem && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{problem.why === 'label' ? t('tiers.editor.problemLabel') : problem.why === 'key' ? t('tiers.editor.problemKey') : t('tiers.editor.problemDup')}</p>}
      {state === 'loading' ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div> : (
        <>
          <label className="mb-5 flex cursor-pointer items-center gap-4 rounded-xl border border-border bg-bg-card px-4 py-3">
            <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={humanMove} onChange={(event) => { setHumanMove(event.currentTarget.checked); setState('ready'); }} />
            <span className="min-w-0">
              <span className="block text-sm text-text-primary">{t('tiers.editor.humanMove')}</span>
              <span className="block text-xs text-text-secondary">{t('tiers.editor.humanMoveHint')}</span>
            </span>
          </label>
          <div aria-hidden="true" className={`mb-2 grid ${COLS} gap-x-3 px-3.5 font-mono text-[11px] uppercase tracking-wider text-text-muted`}>
            <span /><span /><span>{t('tiers.editor.colName')}</span><span>{t('tiers.editor.colKey')}</span><span>{t('tiers.editor.colSearch')}</span><span>{t('tiers.editor.colFade')}</span><span>{t('tiers.editor.colFrom')}</span><span className="text-center">{t('tiers.editor.colAgents')}</span><span className="text-center">{t('tiers.editor.colShared')}</span><span className="text-right">{t('tiers.editor.colOn')}</span><span />
          </div>
          <ul className="grid gap-2">{rows.filter((row) => row.tier.enabled).map(renderRow)}</ul>
          {rows.some((row) => !row.tier.enabled) && (
            <>
              <h2 className="mb-2 mt-6 font-mono text-[11px] uppercase tracking-wider text-text-muted">{t('tiers.editor.offGroup')}</h2>
              <ul className="grid gap-2">{rows.filter((row) => !row.tier.enabled).map(renderRow)}</ul>
            </>
          )}
          <LockedRows locked={locked} supersededOn={supersededOn} onSuperseded={setSupersededOn}
            onEnabled={(key, enabled) => setLocked((list) => list.map((tier) => (tier.key === key ? { ...tier, enabled } : tier)))} />
          <div className="mt-8 grid gap-1.5 font-mono text-xs leading-5 text-text-secondary">
            <p><span className="text-text-primary">off</span> = {t('tiers.editor.noteOff')}</p>
            <p><span className="text-text-primary">auto-fill</span> = {t('tiers.editor.noteFill')}</p>
            <p><span className="text-text-primary">views</span> {t('tiers.editor.noteViews')}</p>
          </div>
        </>
      )}
    </PageShell>
  );
}
