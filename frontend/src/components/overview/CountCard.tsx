import { UI } from '@ui-oracle/shared-ui';
/**
 * One Summary count: files as the headline, chunks under it. A type's document count is chunks (one markdown file is
 * many rows), so "Learnings 483,223" next to "Retros 33,005" read as 15 times more learnings than there are: the
 * files are 56,200 and 2,151 (Nat 2026-12-07: "is it possible to see learning 400k vs retro 33k?"). Until the server
 * has counted the files (GET /api/stats by_type_files, counted off-thread), the card shows chunks alone, as before.
 * `chunks` null: nobody has read the count (yet), which is not 0.
 */
export function CountCard({ label, chunks, files }: { label: string; chunks: number | null; files?: number }) {
  const hasFiles = files !== undefined;
  return (
    <div className={`${UI.card} text-center`}>
      <div className="text-[32px] font-bold text-accent mb-1">{(hasFiles ? files : chunks)?.toLocaleString() ?? '–'}</div>
      <div className="text-xs uppercase text-text-muted tracking-wide">{label}{hasFiles ? ' · files' : ''}</div>
      {hasFiles && chunks !== null && <div className="mt-1 text-xs text-text-secondary">{chunks.toLocaleString()} chunks</div>}
    </div>
  );
}

/** Files of the given types, or undefined while the server has not counted them. */
export function filesOf(byTypeFiles: Record<string, number> | undefined, types?: string[]): number | undefined {
  if (!byTypeFiles) return undefined;
  const keys = types ?? Object.keys(byTypeFiles);
  return keys.reduce((sum, key) => sum + (byTypeFiles[key] ?? 0), 0);
}
