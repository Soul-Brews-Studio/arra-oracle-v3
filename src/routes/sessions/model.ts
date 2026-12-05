import { t } from 'elysia';

export const MAX_SUMMARY_CHARS = 4000;

export const SummaryParams = t.Object({
  id: t.String({ minLength: 1 }),
});

export const SummaryBody = t.Object({
  summary: t.String(),
  oracle: t.Optional(t.String()),
});

/**
 * Shared by the lens read routes (lens-*.ts) — the HTTP half of what MCP already exposes.
 *
 * `src/tools/sessions.ts` lets an AI search and read sessions; these let a human do the same in a
 * browser, and add the one thing MCP has no use for: **summary state**. Every session carries
 * whether it has been summarised, by whom, and whether that summary has been superseded, so the
 * web UI can show the queue of unsummarised work rather than making a person guess.
 *
 * ⚠️ Timestamps come from the corpus as-is. `jsonl-lens/src/export-turso.ts:62-63` adds 7h to a
 * UTC instant and re-serialises with `.toISOString()`, so every `ts` claims UTC while carrying
 * Bangkok local time (Soul-Brews-Studio/jsonl-lens#1). We do not silently correct it here — see
 * the reasoning in `src/sessions/query.ts` — but we do say so in the payload, so a UI cannot
 * present a shifted clock as authoritative without having been told.
 */
export const TZ_NOTE = 'ts values are +7h and mislabelled UTC upstream (jsonl-lens#1); ordering is self-consistent';

export const UNAVAILABLE = {
  available: false,
  error: 'Session corpus is not available on this host.',
  hint: 'Set ORACLE_LENS_DB, or run `just export-turso` in jsonl-lens to build /opt/data/.lens/all.db',
};

export const asBool = (v: string | undefined) => v === 'true' || v === '1';
export const asNum = (v: string | undefined) => (v === undefined ? undefined : Number(v));
