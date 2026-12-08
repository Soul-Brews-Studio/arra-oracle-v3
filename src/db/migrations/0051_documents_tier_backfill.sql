-- Backfill of 0050, the same answer resolveTier gives (src/tiers/resolve.ts) for the tiers that are on by default:
-- the folder rules first (ψ/memory/resonance -> resonance, ψ/memory/principles -> principle, the dream folders -> dream),
-- then the old type (principle -> principle, retro -> retro); every other row keeps the default (learning).
-- One UPDATE, ~41k of 524k rows on the live index (2026-12-08). Only rows still on the default are touched,
-- so running it twice never undoes a move.
--
-- It starts with WITH on purpose. src/storage/migration-repair.ts assumes every statement that starts with UPDATE
-- already ran: it skips it and records the migration. Upgrading an existing database would then get the column and
-- never the backfill (seen on a copy of the live DB: 524,191 rows, all learning). A statement the repair cannot
-- classify makes it stand down, and drizzle runs this file itself. tests/db/tier-backfill.test.ts pins both.
WITH rules(note) AS (SELECT 'folder rule, then type')
UPDATE oracle_documents SET tier = CASE
  WHEN source_file LIKE 'ψ/memory/resonance/%' OR source_file LIKE '%/ψ/memory/resonance/%' THEN 'resonance'
  WHEN source_file LIKE 'ψ/memory/principles/%' OR source_file LIKE '%/ψ/memory/principles/%' THEN 'principle'
  WHEN source_file LIKE 'ψ/writing/dreams/%' OR source_file LIKE '%/ψ/writing/dreams/%'
    OR source_file LIKE 'ψ/memory/dreams/%' OR source_file LIKE '%/ψ/memory/dreams/%' THEN 'dream'
  WHEN type = 'principle' THEN 'principle'
  WHEN type = 'retro' THEN 'retro'
  ELSE tier END
WHERE tier = 'learning' AND (
  type IN ('principle', 'retro')
  OR source_file LIKE 'ψ/memory/resonance/%' OR source_file LIKE '%/ψ/memory/resonance/%'
  OR source_file LIKE 'ψ/memory/principles/%' OR source_file LIKE '%/ψ/memory/principles/%'
  OR source_file LIKE 'ψ/writing/dreams/%' OR source_file LIKE '%/ψ/writing/dreams/%'
  OR source_file LIKE 'ψ/memory/dreams/%' OR source_file LIKE '%/ψ/memory/dreams/%');
