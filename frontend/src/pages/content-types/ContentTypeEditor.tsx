import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppLink, PageHeader, PageShell, UI, useLocale, useT } from '@ui-oracle/shared-ui';
import { ContentTypeSaveError, contentTypesClient, type ContentType, type ContentTypesClient, type Field } from '../../api/content-types';
import { BASE_KEY, colorOf, dropRow, emptyRow, toFields, toRows, typeLabel, type FieldRow } from './model';
import { COLS, FieldEditRow } from './FieldEditRow';
import { LockedFieldRows } from './LockedFieldRows';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const head = 'font-mono text-[11px] uppercase tracking-wider text-text-muted';
const box = 'mb-4 rounded-lg border p-3 text-sm';

const blank = (): ContentType => ({ key: '', label: { en: '', th: '' }, extends: BASE_KEY, default_tier: null, from: [], owner: '', installed: true, enabled: true, nodes: 0, fields: {}, own: [], inherited: [], file: null });

/** Settings › Content types › one type: its own fields editable, the ones from memory locked. Saves with PUT /api/content-types/:key. */
export function ContentTypeEditor({ client = contentTypesClient, typeKey }: { client?: ContentTypesClient; typeKey?: string }) {
  const t = useT();
  const locale = useLocale();
  const params = useParams<{ key: string }>();
  const key = typeKey ?? params.key ?? '';
  const isNew = key === 'new';
  const [type, setType] = useState<ContentType | null>(null);
  const [rows, setRows] = useState<FieldRow[]>([]);
  const [newKey, setNewKey] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'done'>('loading');
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const adopt = (next: ContentType) => { setType(next); setRows(toRows(next)); setVersion((n) => n + 1); };

  useEffect(() => {
    setState('loading');
    if (isNew) { adopt(blank()); setState('ready'); return; }
    client.get(key).then((next) => { adopt(next); setState('ready'); }, (cause) => { setErrors([messageOf(cause)]); setState('ready'); });
  }, [client, key, isNew]);

  const edit = (next: (list: FieldRow[]) => FieldRow[]) => { setRows(next); setState('ready'); };
  const patch = (id: string, change: (row: FieldRow) => FieldRow) => edit((list) => list.map((row) => (row.id === id ? change(row) : row)));
  const drop = (to: string) => { if (dragging && dragging !== to) edit((list) => dropRow(list, dragging, to)); setDragging(null); setOver(null); };
  const lockedNames = useMemo(() => type?.inherited ?? [], [type]);

  async function save() {
    if (!type) return;
    const saveKey = isNew ? newKey.trim() : key;
    const { fields, problem } = toFields(rows);
    if (!saveKey) { setErrors([t('ctypes.editor.problemKey')]); return; }
    if (problem) { setErrors([problem === 'dup' ? t('ctypes.editor.problemDup') : t('ctypes.editor.problemName')]); return; }
    setState('saving');
    setErrors([]);
    try {
      const saved = await client.save(saveKey, { label: type.label.en ? type.label : { en: saveKey, th: saveKey }, extends: type.extends, default_tier: type.default_tier, from: type.from, fields });
      adopt(saved);
      setState('done');
    } catch (cause) {
      setErrors(cause instanceof ContentTypeSaveError && cause.errors.length ? cause.errors : [messageOf(cause)]);
      setState('ready');
    }
  }

  const title = type ? typeLabel(type, locale) || t('ctypes.editor.newType') : key;
  return (
    <PageShell width="wide">
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-text-secondary">
        <AppLink to="/settings/content-types" className="cursor-pointer text-text-secondary hover:text-accent">{t('ctypes.title')}</AppLink>
        <span className="mx-1.5 text-text-muted">/</span><span className="text-text-primary">{title}</span>
      </nav>
      <PageHeader
        title={<span className="flex items-center gap-3"><span className="size-4 rounded-full" style={{ background: colorOf(isNew ? newKey : key) }} />{title}
          {type?.extends && <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-xs font-normal text-text-secondary">{t('ctypes.editor.extends', { type: type.extends })}</span>}</span>}
        subtitle={type ? t('ctypes.editor.line', { tier: type.default_tier ?? '—', from: type.from.length ? type.from.join(', ') : '—', file: type.file ?? '—' }) : ''}
        actions={(
          <>
            <button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => edit((list) => [...list, emptyRow()])}>{t('ctypes.editor.addField')}</button>
            <button type="button" className={`${UI.btnPrimary} cursor-pointer`} disabled={state === 'saving' || !type} onClick={() => void save()}>
              {state === 'saving' ? t('ctypes.editor.saving') : t('ctypes.editor.save')}
            </button>
          </>
        )}
      />
      <p aria-live="polite" className={state === 'done' ? 'mb-4 text-sm text-success' : 'sr-only'}>{state === 'done' ? t('ctypes.editor.saved') : ''}</p>
      {errors.length > 0 && <ul role="alert" className={`${box} grid gap-1 border-red-500/30 bg-red-500/10 text-red-400`}>{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      {isNew && <label className="mb-4 flex items-center gap-3 text-sm text-text-secondary">{t('ctypes.editor.key')}
        <input className={`${UI.input} max-w-xs font-mono`} value={newKey} placeholder="decision" onChange={(event) => setNewKey(event.currentTarget.value.toLowerCase())} /></label>}
      {state === 'loading' ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div> : type && (
        <div className="overflow-x-auto rounded-xl border border-border bg-bg-card">
          <div className="min-w-[760px]">
            <div aria-hidden="true" className={`grid ${COLS} gap-x-3 px-4 py-2.5 ${head}`}>
              <span /><span>{t('ctypes.editor.colField')}</span><span>{t('ctypes.editor.colKind')}</span>
              <span className="text-center">{t('ctypes.editor.colRequired')}</span><span className="text-center">{t('ctypes.editor.colMany')}</span><span>{t('ctypes.editor.colIndex')}</span><span />
            </div>
            <div className={`border-t border-border bg-text-primary/[3%] px-4 py-2 ${head}`}>{t('ctypes.editor.groupOwn', { type: title.toUpperCase() })}</div>
            <ul data-own="true">
              {rows.length === 0 && <li className="border-t border-border px-4 py-3 text-sm text-text-muted">{t('ctypes.editor.noOwn')}</li>}
              {rows.map((row) => (
                <FieldEditRow key={`${row.id}:${version}`} row={row} handlers={{
                  onName: (name) => patch(row.id, (r) => ({ ...r, name: name.toLowerCase() })),
                  onField: (change: Partial<Field>) => patch(row.id, (r) => ({ ...r, field: { ...r.field, ...change } })),
                  onDelete: () => edit((list) => list.filter((item) => item.id !== row.id)),
                  drag: { start: () => setDragging(row.id), over: (event) => { event.preventDefault(); setOver(row.id); }, drop: () => drop(row.id), end: () => { setDragging(null); setOver(null); }, target: over === row.id && dragging !== row.id },
                }} />
              ))}
            </ul>
            <LockedFieldRows names={lockedNames} fields={type.fields} />
          </div>
        </div>
      )}
    </PageShell>
  );
}
