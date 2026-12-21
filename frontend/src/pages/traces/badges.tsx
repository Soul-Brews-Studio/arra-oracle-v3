import { useT } from '@ui-oracle/shared-ui';
import { getDocDisplayInfo } from '../../utils/docDisplay';

const chip = 'inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] text-text-secondary whitespace-nowrap';

export function StatusBadge({ status, hasAwakening }: { status: string; hasAwakening: boolean }) {
  const t = useT();
  const label = status === 'distilled' ? t('traces.status.distilled') : status === 'reviewed' ? t('traces.status.reviewed') : status === 'distilling' ? t('traces.status.distilling') : t('traces.status.raw');
  const tone = status === 'distilled' ? 'border-amber-400/40 bg-amber-400/10 text-amber-300' : status === 'reviewed' ? 'border-sky-400/40 bg-sky-400/10 text-sky-300' : 'border-border text-text-secondary';
  return <span data-trace-status={status} className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${tone}`} title={hasAwakening ? t('traces.awakened') : undefined}>{label}</span>;
}

/** Under Everything the server tags each row with the space it lives in: the same chip Feed shows. */
export function TenantChip({ tenant }: { tenant?: string }) {
  const t = useT();
  if (!tenant) return null;
  return <span className={chip} data-space={tenant} title={t('space.current', { space: tenant })}>{tenant === 'default' ? t('space.name.this-machine') : tenant}</span>;
}

export function ProjectChip({ project }: { project: string | null }) {
  const t = useT();
  const info = getDocDisplayInfo('', project);
  return info.projectDisplay ? <span className={`${chip} font-mono`}>{info.projectDisplay}</span> : <span className={chip}>{t('traces.universal')}</span>;
}

export const Chip = ({ children, title, kind }: { children: React.ReactNode; title?: string; kind?: string }) => <span className={chip} title={title} data-chip={kind}>{children}</span>;

/** project / cross-project / human in the reader's language; a scope the page does not know is shown as stored. */
export function scopeLabel(t: ReturnType<typeof useT>, scope: string): string {
  return scope === 'project' ? t('traces.scope.project') : scope === 'cross-project' ? t('traces.scope.cross') : scope === 'human' ? t('traces.scope.human') : scope;
}
