-- #3436: ids of a private space's notes whose vector in that space's own store may not match the note (written, changed or removed).
-- Ids only, never text. Empty unless a private space is switched on for its own vectors (src/vector/private-todo.ts).
-- Additive only, hand-written like 0062 (no meta snapshot).
CREATE TABLE IF NOT EXISTS `private_vector_todo` (
	`tenant_id` text NOT NULL,
	`doc_id` text NOT NULL,
	`rev` text NOT NULL,
	`tries` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`tenant_id`, `doc_id`)
);
