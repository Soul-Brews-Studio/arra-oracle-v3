import { EmptyState } from '@ui-oracle/shared-ui';

/**
 * Shown when the memory tier holds nothing.
 *
 * The retired copy was "No memories matched this dashboard filter", which is wrong when no filter
 * was applied — it made an empty tier look like a failed query. `/api/v1/memory/recall` reads
 * `oracle_memories`, which is written by hand (manual by decision, Nat 2026-07-25), while the
 * overview counts `oracle_documents`. An empty state has to let a reader tell *empty* from
 * *broken* without reading the schema. See #2859.
 */
export function MemoryEmptyState({ filtered }: { filtered: boolean }) {
  if (filtered) {
    return <EmptyState title="No memories matched this filter. Clear it to see the whole tier." />;
  }
  return (
    <section aria-label="Memory tier is empty">
      <EmptyState title="No memories yet — this is empty, not broken.">
        <p>
          Memories are written by hand. One is created by{' '}
          <code className="font-mono text-[#64b5f6]">POST /api/v1/memory</code> or from Simple mode; nothing distils
          them automatically.
        </p>
        <p className="mx-auto mt-2 max-w-xl">
          <strong className="text-white/80">This is not the document corpus.</strong> Indexed learnings,
          retrospectives and principles are a separate store — browse them under Feed or Search. A document
          count in the thousands and an empty memory tier are both normal at the same time.
        </p>
      </EmptyState>
    </section>
  );
}
