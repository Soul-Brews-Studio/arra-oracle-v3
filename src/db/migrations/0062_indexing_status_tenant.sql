-- #3388: indexing_status.tenant_id, the space an index run is for, so progress, health and the root flag show a run to its own space only.
-- NULL = a whole-store run, or the row from before this migration: read as the default space.
-- Additive only, hand-written like 0056/0059/0060/0061 (no meta snapshot).
ALTER TABLE `indexing_status` ADD COLUMN `tenant_id` text;
