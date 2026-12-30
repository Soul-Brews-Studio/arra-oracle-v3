/** `data <export|import> ...` (#3353): move a data dir between versions or machines, read only on the source. */
import { dataExportCommand } from './data-export.ts';
import { dataImportCommand } from './data-import.ts';

export async function dataCommand(args: string[]): Promise<number> {
  if (args[0] === 'export') return dataExportCommand(args.slice(1));
  if (args[0] === 'import') return dataImportCommand(args.slice(1));
  console.error('usage: data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]');
  console.error('       data import <exportDir> --to <dir> [--dry-run]');
  return 1;
}
