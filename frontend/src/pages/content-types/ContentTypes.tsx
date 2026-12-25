import { useEffect, useState } from 'react';
import { AppLink, PageHeader, PageShell, UI, ZEBRA_ROW, ZEBRA_ROW_HOVER, useLocale, useNavTo, useT } from '@ui-oracle/shared-ui';
import { contentTypesClient, type ContentType, type ContentTypeList, type ContentTypesClient } from '../../api/content-types';
import { BASE_KEY, colorOf, tableTypes, typeLabel } from './model';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const th = 'px-3 py-2.5 text-left font-mono text-[11px] font-normal uppercase tracking-wider text-text-muted';

type Toggle = (type: ContentType, enabled: boolean) => void;

/** One row of the table: dot, name + key, extends, nodes, fields, owner, auto-fill, on/off. Dimmed when its plugin is not installed or the type is off. */
export function TypeRow({ type, locale, onToggle }: { type: ContentType; locale: string; onToggle?: Toggle }) {
  const t = useT();
  const go = useNavTo();
  const to = `/settings/content-types/${encodeURIComponent(type.key)}`;
  const dimmed = !type.installed || !type.enabled;
  return (
    <tr data-type={type.key} data-dimmed={type.installed ? undefined : 'true'} data-off={type.enabled ? undefined : 'true'} onClick={() => go(to)}
      className={`cursor-pointer border-t border-border ${ZEBRA_ROW} ${ZEBRA_ROW_HOVER} ${dimmed ? 'opacity-45' : ''}`}>
      <td className="w-8 py-3 pl-4 pr-0"><span className="block size-3 rounded-full" style={{ background: colorOf(type.key) }} /></td>
      <td className="px-3 py-3">
        <AppLink to={to} className="cursor-pointer font-semibold text-text-primary no-underline hover:text-accent" onClick={(event) => event.stopPropagation()}>
          {typeLabel(type, locale)}
        </AppLink>
        <div className="font-mono text-xs text-text-secondary">{type.key}{type.enabled ? '' : ` · ${t('ctypes.off')}`}</div>
      </td>
      <td className="px-3 py-3 font-mono text-xs text-text-secondary">{type.extends ?? '—'}</td>
      <td className="px-3 py-3 text-right font-mono text-xs">{type.nodes}</td>
      <td className="px-3 py-3 text-right font-mono text-xs">+{type.own.length}</td>
      <td className="px-3 py-3 text-xs text-text-secondary">{type.owner || '—'}</td>
      <td className="px-3 py-3 pr-4 font-mono text-xs text-text-secondary">{type.from.length ? type.from.join(', ') : '—'}</td>
      <td className="px-3 py-3 pr-4 text-right" onClick={(event) => event.stopPropagation()}>
        <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={type.enabled} disabled={!onToggle}
          aria-label={t('ctypes.switch', { type: typeLabel(type, locale) })} onChange={(event) => onToggle?.(type, event.target.checked)} />
      </td>
    </tr>
  );
}

/** The base type is no row (it cannot be switched off): one muted line above the table. */
export function BaseCaption({ types }: { types: ContentType[] }) {
  const t = useT();
  const base = types.find((type) => type.key === BASE_KEY);
  if (!base) return null;
  return <p data-base-caption className="mb-3 font-mono text-xs text-text-secondary">{t('ctypes.baseCaption', { n: Object.keys(base.fields).length })}</p>;
}

/** The one bordered table: an uninstalled plugin's type, or a type that is off, dimmed. The base is the caption above, not a row. */
export function TypesTable({ types, locale, onToggle }: { types: ContentType[]; locale: string; onToggle?: Toggle }) {
  const t = useT();
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-bg-card">
      <table className="w-full min-w-[780px] border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${th} w-8 pl-4 pr-0`} aria-label={t('ctypes.colColor')} />
            <th className={th}>{t('ctypes.colType')}</th>
            <th className={th}>{t('ctypes.colExtends')}</th>
            <th className={`${th} text-right`}>{t('ctypes.colNodes')}</th>
            <th className={`${th} text-right`}>{t('ctypes.colFields')}</th>
            <th className={th}>{t('ctypes.colOwner')}</th>
            <th className={th}>{t('ctypes.colFrom')}</th>
            <th className={`${th} pr-4 text-right`}>{t('ctypes.colOn')}</th>
          </tr>
        </thead>
        <tbody>{tableTypes(types).map((type) => <TypeRow key={type.key} type={type} locale={locale} onToggle={onToggle} />)}</tbody>
      </table>
    </div>
  );
}

/** Settings › Content types (Paper "Content types · node + fields + provenance"): every memory is a node of one type. */
export function ContentTypes({ client = contentTypesClient }: { client?: ContentTypesClient }) {
  const t = useT();
  const locale = useLocale();
  const go = useNavTo();
  const [data, setData] = useState<ContentTypeList | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { client.list().then(setData, (cause) => setError(messageOf(cause))); }, [client]);

  const toggle: Toggle = (type, enabled) => {
    setError('');
    client.setEnabled(type.key, enabled).then(() => client.list()).then(setData, (cause) => setError(messageOf(cause)));
  };

  return (
    <PageShell width="wide">
      <PageHeader title={t('ctypes.title')} subtitle={t('ctypes.subtitle')}
        actions={<button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => go('/settings/content-types/new')}>{t('ctypes.add')}</button>} />
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {data?.errors.map((message) => <p key={message} role="alert" className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">{message}</p>)}
      {!data && !error ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div> : data && (
        <>
          <BaseCaption types={data.types} />
          <TypesTable types={data.types} locale={locale} onToggle={toggle} />
          <div className="mt-6 grid gap-1.5 font-mono text-xs leading-5 text-text-secondary">
            <p>{t('ctypes.noteFile')}</p>
            <p>{t('ctypes.noteDimmed')}</p>
            <p>{t('ctypes.noteOff')}</p>
          </div>
        </>
      )}
    </PageShell>
  );
}
