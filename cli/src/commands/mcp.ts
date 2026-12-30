#!/usr/bin/env bun
/**
 * `arra mcp`: the tools of an arra for an agent, over stdin and stdout. Which arra: the one that lives in the folder that is named; else the one that the
 * environment names, as ever; else your own, unless this machine had another one before it.
 */
import path from "node:path";
import { builtinHelpFor, renderCommandHelp } from "../../../src/cli/help.ts";
import { guard } from "../../../src/own/app.ts";
import { placeOf } from "../../../src/own/hear.ts";
import { at, typed } from "../../../src/own/say.ts";
import { makeArra, noneHere, openArra, whatWentWrong } from "../lib/make-arra.ts";
import { beArra } from "../lib/name-arra.ts";
import { homeFolder, ownArraForAgent, ownRoot, type OwnArra } from "../lib/own-arra.ts";

const FLAGS = ["--read-only", "--all-tools", "--help", "-h"];

export function printMcpHelp(): void {
  console.log(renderCommandHelp({
    ...builtinHelpFor("mcp")!,
    usage: "arra-cli mcp [--read-only] [--all-tools] [<folder>]",
    flags: {
      "<folder>": "the arra that lives there: ~/arra is your own",
      "--read-only": "disable write-capable MCP tools",
      "--all-tools": "your own arra: every tool of a server, and not only ask, remember, forget and read",
      "--help, -h": "show this help",
    },
    examples: ["arra-cli mcp", "arra-cli mcp --read-only", "arra-cli mcp ~/arra"],
  }));
}

/** The arra that lives in this folder. Your own is made where it is not there yet: its line for an agent may be the first that is typed. */
async function arraOf(named: string): Promise<OwnArra> {
  const place = placeOf(named, process.cwd(), homeFolder()), found = openArra(place), own = ownRoot();
  if (found) return found;
  if (place !== own) throw new Error(`No arra lives in ${at(place)}. Yours: arra mcp ${typed(own)}`);
  return makeArra(own, console.error);
}

export async function mcpCommand(args: string[]): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    printMcpHelp();
    return 0;
  }

  const named = args.find((arg) => /[/~.]/.test(arg)), bad = args.find((arg) => arg !== named && !FLAGS.includes(arg));
  if (bad) {
    console.error(`unknown mcp option: ${bad}`);
    printMcpHelp();
    return 1;
  }

  const originalLog = console.log;
  process.env.ORACLE_LOG_TARGET ??= "stderr";
  console.log = (...parts: unknown[]) => console.error(...parts);

  try {
    const arra = named ? await arraOf(named) : ownArraForAgent();
    if (!arra) noneHere(); // yours cannot be opened: said, before a new and empty one is made at the older place
    if (arra?.own && !args.includes("--all-tools")) {
      const readOnly = args.includes("--read-only") || process.env.ORACLE_READ_ONLY === "true";
      const second = [process.execPath, path.join(import.meta.dir, "own-agent.ts"), "mcp", arra.root, ...(readOnly ? ["--read-only"] : [])];
      await (await import("../../../src/own/agent-front.ts")).waitForAgent(second);
      return 0;
    }
    if (arra) await beArra(arra);
    if (arra?.own) await openForAgent();
    const { main } = await import("../../../src/index.ts");
    await main(); // connected: from here stdout belongs to the agent, so console.log stays on stderr
    if (arra?.own) (await import("../../../src/own/up-to-date.ts")).followAnAgent();
    return 0;
  } catch (error) {
    console.log = originalLog;
    console.error(whatWentWrong(error));
    return 1;
  }
}

/** Your own arra never has a server, whatever the shell says for another one; and its private notes stay closed where the shell does not name them. */
async function openForAgent(): Promise<void> {
  process.env.ORACLE_MCP_AUTOSTART_HTTP = "0";
  await guard();
}
