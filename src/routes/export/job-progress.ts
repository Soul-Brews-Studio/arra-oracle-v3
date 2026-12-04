// The export job routes' options and the progress lookup the two progress routes share.
import { defaultExportJobManager, type ExportJobManager } from './jobs.ts';
import { createExportProgressResponse, readRememberedExportProgress } from './progress.ts';

/** The job manager the export job routes read; tests pass their own. */
export type ExportJobOptions = { manager?: ExportJobManager };

export function jobManager(options: ExportJobOptions): ExportJobManager {
  return options.manager ?? defaultExportJobManager;
}

export function queryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function progressLookup(manager: ExportJobManager, id: string) {
  return () => manager.get(id) ?? readRememberedExportProgress(id);
}

export function progressResponse(manager: ExportJobManager, id: string, set: { status?: unknown }) {
  if (!id) {
    set.status = 400;
    return { error: 'jobId query parameter is required' };
  }
  const lookup = progressLookup(manager, id);
  if (!lookup()) {
    set.status = 404;
    return { error: 'Export job not found', id };
  }
  return createExportProgressResponse(id, lookup);
}
