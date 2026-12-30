/**
 * Dispatch for the vault + local DB + hub commands of issue #3110.
 *
 * cli.ts routes here in one line (it sits at its line budget). Every command except `init`
 * is a thin caller of the HTTP API, so CLI, MCP and skills always agree.
 */

import "../../../../src/db/sqlite-runtime.ts"; // first: before `init` makes a Database (#3056)
import { builtinHelpFor, renderCommandHelp } from "../../../../src/cli/help.ts";
import { initCommand, statusCommand } from "./init-status.ts";
import { shareCommand, snapshotCommand, syncCommand } from "./vault.ts";
import { findCommand, openCommand } from "./search-read.ts";
import { graphCommand, ontologyCommand } from "./graph.ts";
import { discoverCommand, hubCommand, hubsCommand, joinCommand, retireCommand, serveHubCommand } from "./hub.ts";

type Handler = (args: string[]) => Promise<number>;

const HANDLERS: Record<string, Handler> = {
  init: initCommand,
  status: statusCommand,
  share: shareCommand,
  sync: syncCommand,
  snapshot: snapshotCommand,
  find: findCommand,
  search: findCommand,
  open: openCommand,
  read: openCommand,
  hub: hubCommand,
  join: joinCommand,
  hubs: hubsCommand,
  discover: discoverCommand,
  retire: retireCommand,
  serve: serveHubCommand,
  graph: graphCommand,
  ontology: ontologyCommand,
};

export const ARRA_COMMANDS = Object.keys(HANDLERS);

export async function runArraCommand(cmd: string, args: string[]): Promise<number> {
  const handler = HANDLERS[cmd];
  if (!handler) {
    console.error(`unknown arra command: ${cmd}`);
    return 1;
  }
  if (args.includes("--help") || args.includes("-h")) {
    const help = builtinHelpFor(cmd);
    if (help) { console.log(renderCommandHelp(help)); return 0; }
  }
  return handler(args);
}
