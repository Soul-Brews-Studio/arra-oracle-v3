// View-model for the Storage page: one detail row per storage / migration fact.
import type { SettingsSystemResponse } from '../../../api/storage';

export type StorageDetailRow = { label: string; value: string | number; detail: string };

export function display(value: string | number | null | undefined): string | number {
  return value === null || value === undefined || value === '' ? 'not configured' : value;
}

export function migrationLabel(settings: SettingsSystemResponse): string {
  const m = settings.migrations;
  if (!m) return 'unknown';
  if (!m.tablePresent) return 'table missing';
  return m.status === 'current' ? 'current' : `${m.pendingCount ?? 0} pending`;
}

export function storageSummaryRows(settings: SettingsSystemResponse): StorageDetailRow[] {
  const s = settings.storage;
  const m = settings.migrations;
  return [
    {
      label: 'Active backend',
      value: display(s.activeBackend),
      detail: `Configured ${display(s.configuredBackend)}; default ${display(s.defaultBackend)}.`,
    },
    { label: 'Database path', value: display(s.dbPath), detail: 'SQLite or remote-backed database location reported by the runtime.' },
    { label: 'Data directory', value: display(s.dataDir), detail: 'Directory used for local files, indexes, and runtime storage state.' },
    { label: 'Repository root', value: display(s.repoRoot), detail: 'Resolved project root used when storage paths are relative.' },
    {
      label: 'Migration state',
      value: migrationLabel(settings),
      detail: m ? `${m.appliedCount ?? 0}/${m.availableCount ?? 0} migrations applied.` : 'Migration status not reported.',
    },
    {
      label: 'Latest known',
      value: display(m?.latestKnown),
      detail: `Latest applied at ${display(m?.latestAppliedAt)}.`,
    },
  ];
}

/** Embedder line: backend · model, or the primary collection when no global model is set. */
export function embedderLine(settings: SettingsSystemResponse): string {
  const e = settings.embedder;
  if (!e) return 'not reported';
  const primary = e.collections?.find((c) => c.primary) ?? e.collections?.[0];
  const model = e.model ?? primary?.model;
  const backend = e.backend && e.backend !== 'none' ? e.backend : primary?.provider ?? 'none';
  return model ? `${backend} · ${model}` : backend;
}
