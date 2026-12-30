#!/usr/bin/env bun
import './lib/first.ts'; // first: can this run here, and is your own arra meant? Said in the environment, before anything reads it

import { askThisMachineDirectly } from "../../src/arra/loopback-base.ts";
import { discoverPlugins } from "./plugin/loader.ts";
import { registerPlugins, resolveCommand, listCommands } from "./plugin/registry.ts";
import { invokePluginCommand } from "./plugin/invoke.ts";
import { pluginsList } from "./commands/plugins-list.ts";
import { pluginsRemove } from "./commands/plugins-remove.ts";
import { pluginsInfo } from "./commands/plugins-info.ts";
import { pluginsDisable, pluginsEnable } from "./commands/plugins-toggle.ts";
import { sessionList } from "./commands/session-list.ts";
import { sessionShow } from "./commands/session-show.ts";
import { sessionContext } from "./commands/session-context.ts";
import { menuCommand } from "./commands/menu.ts";
import { configCommand, useCommand } from "./commands/config.ts";
import { askCommand } from "./commands/ask.ts";
import { doctorCommand } from "./commands/doctor.ts";
import { completionsCommand } from "./commands/completions.ts";
import { installCommand } from "./commands/install.ts";
import { mcpCommand } from "./commands/mcp.ts";
import { ownCommand } from "./commands/own.ts";
import { searchCommand } from "./commands/search.ts";
import { vectorConfigCommand } from "./commands/vector-config.ts";
import { CLI_VERSION, builtinHelpFor, hasHelpFlag, renderCommandHelp, renderRootHelp } from "../../src/cli/help.ts";

/** Gives the line that says how many there are. */
async function loadAll(): Promise<string> {
  const { plugins, bundled, user } = await discoverPlugins();
  registerPlugins(plugins);
  const total = bundled + user;
  const parts: string[] = [`${bundled} bundled`];
  if (user > 0) parts.push(`${user} user`);
  return `loaded ${total} plugin${total !== 1 ? "s" : ""} (${parts.join(", ")})`;
}

function printBuiltinHelp(command: string | undefined): boolean {
  const help = builtinHelpFor(command);
  if (!help) return false;
  console.log(renderCommandHelp(help));
  return true;
}

function printScopedBuiltinHelp(command: string, args: string[]): boolean {
  const sub = args[0]?.toLowerCase();
  if (sub && sub !== "--help" && sub !== "-h" && printBuiltinHelp(`${command} ${sub}`)) return true;
  return printBuiltinHelp(command);
}

async function main() {
  askThisMachineDirectly(); // first: a plugin's command runs in this process and may ask the server with a token
  const args = process.argv.slice(2);
  const atIndex = args.indexOf("--at");
  if (atIndex >= 0) {
    const target = args[atIndex + 1];
    if (!target) {
      console.error("usage: arra --at <name> <command>");
      process.exit(1);
    }
    process.env.ARRA_AT = target;
    args.splice(atIndex, 2);
  }
  const cmd = args[0]?.toLowerCase();

  if (cmd === "--version" || cmd === "-v" || cmd === "version") {
    console.log(`arra-cli v${CLI_VERSION}`);
    return;
  }

  if (!cmd || (cmd === "--help" || cmd === "-h") && !args[1]) {
    const code = cmd ? null : await ownCommand([]);
    if (code !== null) process.exit(code);
    if (cmd) console.log("Notes of your own, kept and asked without a server: arra help\n");
    console.log(await loadAll());
    const commands = listCommands().map(c => ({ command: c.command, help: c.help }));
    console.log(renderRootHelp(commands));
    return;
  }

  if (cmd === "-h") {
    const subcmd = args[1]!.toLowerCase(); // `-h` alone was answered above
    if (printBuiltinHelp(subcmd)) return;
    console.log(await loadAll());
    const command = resolveCommand(subcmd);
    if (!command) {
      console.error(`unknown command: ${args[1]}`);
      process.exit(1);
    }
    console.log(renderCommandHelp(command));
    return;
  }

  if (/^(init|status|share|sync|snapshot|find|open|hub|join|hubs|discover|retire|graph|ontology)$/.test(cmd) || (cmd === "search" && args.some((a) => a === "--grouped" || /^(self|shared):/.test(a))) || (cmd === "read" && args[1]?.startsWith("hub:")) || (cmd === "serve" && args.includes("--hub"))) process.exit(await (await import("./commands/arra/index.ts")).runArraCommand(cmd, args.slice(1))); // #3110 vault + hub

  if (cmd === "completions") {
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    process.exit(await completionsCommand(args.slice(1)));
  }

  if (cmd === "config") {
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    process.exit(await configCommand(args.slice(1)));
  }

  if (cmd === "doctor") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    process.exit(await doctorCommand(args.slice(1)));
  }

  if (cmd === "mine") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { mineCommand } = await import("../../src/cli/mine.ts");
    process.exit(await mineCommand(args.slice(1)));
  }

  if (cmd === "huginn") {
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    const { huginnCommand } = await import("./commands/huginn.ts");
    process.exit(await huginnCommand(args.slice(1)));
  }

  if (cmd === "vector-config" || cmd === "vector") { // `arra vector embedders ...` is the same command (#3123)
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    process.exit(await vectorConfigCommand(args.slice(1)));
  }

  if (cmd === "changelog") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { changelogCommand } = await import("../../src/cli/commands/changelog.ts");
    process.exit(await changelogCommand(args.slice(1)));
  }

  if (cmd === "mcp") {
    const code = await mcpCommand(args.slice(1));
    if (code) process.exit(code);
    return; // connected: the program ends when the agent's input ends
  }

  if (cmd === "search") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    process.exit(await searchCommand(args.slice(1)));
  }

  if (cmd === "ask") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    process.exit(await askCommand(args.slice(1)));
  }

  if (cmd === "install") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    process.exit(await installCommand(args.slice(1)));
  }

  if (cmd === "serve") {
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    const { serveCommand, serveCommandPlan } = await import("./commands/serve.ts");
    const plan = serveCommandPlan(args);
    if (plan.kind === "delegate") process.exit(await serveCommand(["serve", ...plan.args]));
    if (plan.kind === "foreground") process.exit(await serveCommand(["serve", "foreground"]));
    console.error(plan.message);
    process.exit(1);
  }

  if (cmd === "release") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { releaseCommand } = await import("../../src/cli/commands/release.ts");
    process.exit(await releaseCommand(args.slice(1)));
  }

  if (cmd === "export") process.exit(await (await import("../../src/cli/commands/export.ts")).exportCommand(args.slice(1)));
  if (cmd === "import") process.exit(await (await import("../../src/cli/commands/import.ts")).importCommand(args.slice(1)));

  if (cmd === "migrate") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { migrateCommand } = await import("../../src/cli/commands/migrate.ts");
    process.exit(await migrateCommand(args.slice(1)));
  }

  if (cmd === "seed") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { seedCommand } = await import("../../src/cli/commands/seed.ts");
    process.exit(await seedCommand(args.slice(1)));
  }

  if (cmd === "backup") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    const { backupCommand } = await import("../../src/cli/commands/backup.ts");
    process.exit(await backupCommand(args.slice(1)));
  }

  if (cmd === "use") {
    if (hasHelpFlag(args.slice(1))) return printBuiltinHelp(cmd);
    process.exit(await useCommand(args.slice(1)));
  }

  if (cmd === "session") {
    const sub = args[1]?.toLowerCase();
    const rest = args.slice(2);
    if (hasHelpFlag(rest)) return printScopedBuiltinHelp(cmd, args.slice(1));
    if (sub === "list" || sub === "ls") {
      process.exit(await sessionList(rest));
    }
    if (sub === "show") {
      process.exit(await sessionShow(rest));
    }
    if (sub === "context") {
      process.exit(await sessionContext(rest));
    }
    if (!sub || sub === "--help" || sub === "-h") return printBuiltinHelp(cmd);
    console.error(`\x1b[31m✗\x1b[0m unknown session subcommand: ${args[1]}`);
    console.error("  try: arra-cli session list|show|context");
    process.exit(1);
  }

  if (cmd === "menu") {
    if (!args[1] || hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    process.exit(await menuCommand(args.slice(1)));
  }

  if (cmd === "plugins") {
    if (hasHelpFlag(args.slice(1))) return printScopedBuiltinHelp(cmd, args.slice(1));
    const { pluginsCommand } = await import("./commands/plugins.ts");
    process.exit(await pluginsCommand(args.slice(1)));
  }

  if (cmd === "plugin") {
    const sub = args[1]?.toLowerCase();
    const rest = args.slice(2);
    if (!sub || sub === "--help" || sub === "-h") return printBuiltinHelp(cmd);
    if (hasHelpFlag(rest)) return printScopedBuiltinHelp(cmd, args.slice(1));
    if (sub === "install") {
      const { runInstallCli } = await import("./commands/plugins-install.ts");
      process.exit(await runInstallCli(rest));
    }
    if (sub === "search") process.exit(await (await import("./commands/plugins-provides.ts")).pluginsSearch(rest));
    if (sub === "index") process.exit(await (await import("./commands/plugins-index.ts")).pluginsIndex(rest));
    if (sub === "list" || sub === "ls") {
      process.exit(await pluginsList(rest));
    }
    if (sub === "remove" || sub === "rm") {
      process.exit(await pluginsRemove(rest));
    }
    if (sub === "info") {
      process.exit(await pluginsInfo(rest));
    }
    if (sub === "disable") process.exit(await pluginsDisable(rest));
    if (sub === "enable") process.exit(await pluginsEnable(rest));
    console.error(`\x1b[31m✗\x1b[0m unknown plugin subcommand: ${args[1]}`);
    console.error("  try: arra-cli plugin list|search|index|info|install|remove|enable|disable");
    process.exit(1);
  }

  const loaded = await loadAll();
  const command = resolveCommand(cmd);
  const code = command ? null : await ownCommand(args); // a folder, a question, `remember` ...: an arra of your own
  if (code !== null) process.exit(code);
  console.log(loaded);
  if (!command) {
    console.error(`\x1b[31m✗\x1b[0m unknown command: ${args[0]}`);
    console.error(`  run 'arra-cli --help' to see available commands`);
    process.exit(1);
  }
  if (hasHelpFlag(args.slice(1))) {
    console.log(renderCommandHelp(command));
    return;
  }

  const result = await invokePluginCommand(command, {
    source: "cli",
    args: args.slice(1),
    writer: (...parts: unknown[]) => console.log(...parts),
  });
  if (result.ok && result.output) {
    console.log(result.output);
  } else if (!result.ok) {
    console.error(result.error ?? "plugin failed");
    process.exit(1);
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
