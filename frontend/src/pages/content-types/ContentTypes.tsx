import { useEffect, useState } from 'react';
import { AppLink, PageHeader, PageShell, UI, ZEBRA_ROW, ZEBRA_ROW_HOVER, useLocale, useNavTo, useT } from '@ui-oracle/shared-ui';
import { contentTypesClient, type ContentType, type ContentTypeList, type ContentTypesClient } from '../../api/content-types';
import { BASE_KEY, colorOf, fieldsCount, sortTypes, typeLabel } from './model';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const th = 'px-3 py-2.5 text-left font-mono text-[11px] font-normal uppercase tracking-wider text-text-muted';

/** One row of the table: dot, name + key, extends, nodes, fields, owner, auto-fill. Dimmed when its plugin is not installed. */
export function TypeRow({ type, locale }: { type: ContentType; locale: string }) {
  const go = useNavTo();
  const to = `/settings/content-types/${encodeURIComponent(type.key)}`;
  const base = type.key === BASE_KEY;
  return (
    <tr data-type={type.key} data-dimmed={type.installed ? undefined : 'true'} onClick={() => go(to)}
      className={`cursor-pointer border-t border-border ${base ? 'bg-accent/10' : `${ZEBRA_ROW} ${ZEBRA_ROW_HOVER}`} ${type.installed ? '' : 'opacity-45'}`}>
      <td className="w-8 py-3 pl-4 pr-0"><span className="block size-3 rounded-full" style={{ background: colorOf(type.key) }} /></td>
      <td className="px-3 py-3">
        <AppLink to={to} className="cursor-pointer font-semibold text-text-primary no-underline hover:text-accent" onClick={(event) => event.stopPropagation()}>
          {typeLabel(type, locale)}{base ? ' · base' : ''}
        </AppLink>
        <div className="font-mono text-xs text-text-secondary">{type.key}</div>
      </td>
      <td className="px-3 py-3 font-mono text-xs text-text-secondary">{type.extends ?? '—'}</td>
      <td className="px-3 py-3 text-right font-mono text-xs">{type.nodes}</td>
      <td className="px-3 py-3 text-right font-mono text-xs">{fieldsCount(type)}</td>
      <td className="px-3 py-3 text-xs text-text-secondary">{type.owner || '—'}</td>
      <td className="px-3 py-3 pr-4 font-mono text-xs text-text-secondary">{type.from.length ? type.from.join(', ') : '—'}</td>
    </tr>
  );
}

/** The one bordered table: the base row first, an uninstalled plugin's type dimmed. */
export function TypesTable({ types, locale }: { types: ContentType[]; locale: string }) {
  const t = useT();
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-bg-card">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${th} w-8 pl-4 pr-0`} aria-label={t('ctypes.colColor')} />
            <th className={th}>{t('ctypes.colType')}</th>
            <th className={th}>{t('ctypes.colExtends')}</th>
            <th className={`${th} text-right`}>{t('ctypes.colNodes')}</th>
            <th className={`${th} text-right`}>{t('ctypes.colFields')}</th>
            <th className={th}>{t('ctypes.colOwner')}</th>
            <th className={`${th} pr-4`}>{t('ctypes.colFrom')}</th>
          </tr>
        </thead>
        <tbody>{sortTypes(types).map((type) => <TypeRow key={type.key} type={type} locale={locale} />)}</tbody>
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

  return (
    <PageShell width="wide">
      <PageHeader title={t('ctypes.title')} subtitle={t('ctypes.subtitle')}
        actions={<button type="button" className={`${UI.btn} cursor-pointer`} onClick={() => go('/settings/content-types/new')}>{t('ctypes.add')}</button>} />
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {data?.errors.map((message) => <p key={message} role="alert" className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">{message}</p>)}
      {!data && !error ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div> : data && (
        <>
          <TypesTable types={data.types} locale={locale} />
          <div className="mt-6 grid gap-1.5 font-mono text-xs leading-5 text-text-secondary">
            <p>{t('ctypes.noteFile')}</p>
            <p>{t('ctypes.noteDimmed')}</p>
          </div>
        </>
      )}
    </PageShell>
  );
}
