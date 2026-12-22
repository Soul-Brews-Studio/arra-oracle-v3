#!/usr/bin/env bun
// Only the command that runs is loaded: loading the config creates the default data dir, which `notes --data-dir` must not do.

function printUsage(): void {
  console.error('usage: bun run src/cli/index.ts <export|data|vectors|notes|serve|canvas-plugins|canvas-serve|vector-config|mine> ...');
  console.error('  export: bun run src/cli/index.ts export --format json|markdown [--out <file>]');
  console.error('  data: bun run src/cli/index.ts data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]');
  console.error('        bun run src/cli/index.ts data import <exportDir> --to <dir> [--dry-run]');
  console.error('  vectors: bun run src/cli/index.ts vectors purge-private [--model <key>] [--apply [--clear-manifest]] [--data-dir <dir>]');
  console.error('           bun run src/cli/index.ts vectors manifest-orphans [--model <key>] [--apply] [--data-dir <dir>]  (apply moves rows to a backup table)');
  console.error('  notes: bun run src/cli/index.ts notes clean|empty-space|remove|strip-snippets|reclaim|restore ...  (deletes, or puts a backup back; dry run unless --apply)');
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

  if (args[0] === 'serve') process.exit(await (await import('./commands/serve.ts')).serveCommand(args));
  if (args[0] === 'canvas-plugins') process.exit(await (await import('./commands/canvas-plugins.ts')).canvasPluginsCommand(args));
  if (args[0] === 'canvas-serve') process.exit(await (await import('./commands/canvas-serve.ts')).canvasServeCommand(args));
  if (args[0] === 'export') process.exit(await (await import('./commands/export.ts')).exportCommand(args));
  if (args[0] === 'vector-config') process.exit(await (await import('./commands/vector-config.ts')).vectorConfigCommand(args));
  if (args[0] === 'data') process.exit(await (await import('./commands/data.ts')).dataCommand(args.slice(1)));
  if (args[0] === 'vectors') process.exit(await (await import('./commands/vectors.ts')).vectorsCommand(args.slice(1)));
  if (args[0] === 'notes') process.exit(await (await import('./commands/notes.ts')).notesCommand(args.slice(1)));
  if (args[0] === 'mine') process.exit(await (await import('./mine.ts')).mineCommand(args.slice(1)));

  console.error(`unknown command: ${args[0]}`);
  printUsage();
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
