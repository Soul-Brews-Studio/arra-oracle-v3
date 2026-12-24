/**
 * The directory of a space under `<dir>/tenants/` (#3388). New data goes to the lowercased id. On a case-sensitive file
 * system an earlier build may have written `tenants/Blue/` for the space now spelled `blue`: that directory is not moved,
 * and its files stay readable by their space: where the lowercased directory does not hold `name` yet and a directory
 * that differs only in case does, that one answers (the first by name when several do). On macOS (case-insensitive) both
 * spellings were always one directory, so the first check already finds it.
 */
import fs from 'node:fs';
import path from 'node:path';

export function tenantDirSegment(tenantsRoot: string, segment: string, name: string): string {
  try {
    if (fs.existsSync(path.join(tenantsRoot, segment, name))) return segment;
    const legacy = fs.readdirSync(tenantsRoot)
      .filter((entry) => entry !== segment && entry.toLowerCase() === segment && fs.existsSync(path.join(tenantsRoot, entry, name)))
      .sort();
    return legacy[0] ?? segment;
  } catch {
    return segment; // no tenants directory yet
  }
}
