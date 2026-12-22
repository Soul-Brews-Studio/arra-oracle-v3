#!/usr/bin/env bun

import { exportCommand } from './commands/export.ts';
import { serveCommand } from './commands/serve.ts';
import { canvasPluginsCommand } from './commands/canvas-plugins.ts';
import { canvasServeCommand } from './commands/canvas-serve.ts';
import { vectorConfigCommand } from './commands/vector-config.ts';
import { mineCommand } from './mine.ts';
import { dataCommand } from './commands/data.ts';
import { vectorsCommand } from './commands/vectors.ts';

function printUsage(): void {
  console.error('usage: bun run src/cli/index.ts <export|data|vectors|private-store|serve|canvas-plugins|canvas-serve|vector-config|mine> ...');
  console.error('  export: bun run src/cli/index.ts export --format json|markdown [--out <file>]');
  console.error('  data: bun run src/cli/index.ts data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]');
  console.error('        bun run src/cli/index.ts data import <exportDir> --to <dir> [--dry-run]');
  console.error('  vectors: bun run src/cli/index.ts vectors purge-private [--model <key>] [--apply [--clear-manifest]] [--data-dir <dir>]');
  console.error('           bun run src/cli/index.ts vectors manifest-orphans [--model <key>] [--apply] [--data-dir <dir>]  (apply moves rows to a backup table)');
  console.error('  private-store: bun run src/cli/index.ts private-store fill|move-old-rows|undo-move|backup|restore|status --space <id> ...  (dry run unless --apply)');
  console.error('  serve:  bun run src/cli/index.ts serve <start|stop|status> [--foreground|--background] [--json]');
  console.error('  canvas-plugins: bun run src/cli/index.ts canvas-plugins [--kind three|react] [--id <id>] [--json]');
  console.error('  canvas-serve: bun run src/cli/index.ts canvas-serve [--port N] [--api-base URL]');
  console.error('  vector-config: bun run src/cli/index.ts vector-config list|get|set|add|remove|set-primary [--json]');
  console.error('  mine: bun run src/cli/index.ts mine <dir> [--db-path <file>] [--dry-run]');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    printUsage();
    process.exit(1);
  }

  if (args[0] === 'serve') process.exit(await serveCommand(args));
  if (args[0] === 'canvas-plugins') process.exit(await canvasPluginsCommand(args));
  if (args[0] === 'canvas-serve') process.exit(await canvasServeCommand(args));
  if (args[0] === 'export') process.exit(await exportCommand(args));
  if (args[0] === 'vector-config') process.exit(await vectorConfigCommand(args));
  if (args[0] === 'data') process.exit(await dataCommand(args.slice(1)));
  if (args[0] === 'vectors') process.exit(await vectorsCommand(args.slice(1)));
  // Loaded only when it runs: it opens vector stores.
  if (args[0] === 'private-store') process.exit(await (await import('./commands/private-store-cli.ts')).privateStoreCommand(args.slice(1)));
  if (args[0] === 'mine') process.exit(await mineCommand(args.slice(1)));

  console.error(`unknown command: ${args[0]}`);
  printUsage();
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
