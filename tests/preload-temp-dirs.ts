/**
 * bunfig.toml preload: every test file removes the temp dirs it registered (tests/_support/temp-dir.ts).
 *
 * Tests left their mkdtemp dirs behind: 18 GB under the system temp dir on one machine by 2026-12-22 (15k
 * `plugin-split-gate` dirs, 6k `arra-all-spaces`, 4k `data-link-target`). bun evaluates a preload again for each test
 * file under --isolate, and runs a preload's afterAll after the file's own afterAll hooks, so this is the last thing a
 * file does: its servers and children are already stopped.
 */
import { afterAll } from 'bun:test';
import { removeTempDirs } from './_support/temp-dir.ts';

afterAll(removeTempDirs);
