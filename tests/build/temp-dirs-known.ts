// Test files that create a temp dir (mkdtemp) and never remove it. It held 78 files on 2026-12-22 and is empty since
// they moved to tempDir (tests/_support/temp-dir.ts). Keep it empty: tests/build/temp-dirs-removed.test.ts fails on a
// new file that does it, and on a listed file that no longer does.
export const LEAVES_TEMP_DIRS: string[] = [];

// Test files that still call mkdtemp themselves and remove the dir by hand. The text check cannot see whether that
// removal is reached, so a new test uses tempDir instead: this number only goes down.
export const RAW_MKDTEMP_FILES = 474;
