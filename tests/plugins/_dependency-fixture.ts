import type { LoadedUnifiedPlugin } from "@/plugins/unified-loader.ts";

/** A loaded plugin for the resolver tests; `ranges` is what plugin.json wrote as `{ "name": "range" }`. */
export function loaded(name: string, depends: string[] = [], options: { version?: string; ranges?: Record<string, string>; refused?: string } = {}): LoadedUnifiedPlugin {
  return {
    dir: `/plugins/${name}`,
    entryPath: `/plugins/${name}/index.ts`,
    ...(options.refused ? { refused: options.refused } : {}),
    manifest: {
      name,
      version: options.version ?? "1.0.0",
      entry: "./index.ts",
      sdk: "^0.0.1",
      depends,
      ...(options.ranges ? { dependRanges: options.ranges } : {}),
      apiRoutes: [],
      mcpTools: [],
      proxy: [],
      menu: [],
      cliSubcommands: [],
      exportFormats: [],
      vectorEngines: [],
    },
  };
}
