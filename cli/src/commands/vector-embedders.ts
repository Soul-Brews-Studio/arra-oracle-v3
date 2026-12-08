import { emit } from "./_output.ts";
import { sessionFetch } from "./session-api.ts";

const ENDPOINT = "/api/v1/vector/embedders";

const HELP = `arra-cli vector embedders <subcommand>\n
Embedding services speak the embedder contract (docs/design/embedder-contract.md). Core keeps only the endpoint.\n
Subcommands:\n  list                              list registered embedding services\n  add <name> <endpoint>             register one [--model <name>] [--plugin <name>] [--disabled]\n  test <name>                       /health, /info and one probe embed: dimension, latency, models\n  rm <name>                         unregister one (a collection that still names it falls back to FTS)\n
Examples:\n  arra-cli vector embedders add gpu http://127.0.0.1:11445 --model bge-m3\n  arra-cli vector embedders test gpu\n  arra-cli vector embedders list\n  arra-cli vector embedders rm gpu\n
Choose a service for a collection: arra-cli vector-config set <collection> --embedder-service <name>\nOutput format: default JSON; pass --json or --yml for explicit format.`;

function usage(message: string): never { throw new Error(message); }
function hasHelpFlag(args: string[]): boolean { return args.includes("--help") || args.includes("-h"); }
function positional(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (["--model", "--plugin"].includes(args[i])) { i++; continue; }
    if (!args[i].startsWith("--")) out.push(args[i]);
  }
  return out;
}
function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (!value || value.startsWith("--")) usage(`usage: ${name} <value>`);
  return value;
}
function name(args: string[], command: string): string {
  const value = positional(args)[0];
  if (!value) usage(`usage: arra-cli vector embedders ${command} <name>`);
  return value;
}

/** Send the request, print the answer, and say whether it worked. The body is printed on an error status too: it holds the reason. */
async function send(path: string, method: string, args: string[], body?: unknown): Promise<number> {
  const response = await sessionFetch(path, {
    method,
    ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data: unknown;
  try { data = JSON.parse(text); } catch { data = { error: text || response.statusText }; }
  emit(data, args);
  return response.ok ? 0 : 1;
}

export async function vectorEmbeddersCommand(args: string[]): Promise<number> {
  if (hasHelpFlag(args)) { console.log(HELP); return 0; }
  const [raw = "list", ...rest] = args;
  const sub = raw.toLowerCase();
  try {
    if (sub === "list" || sub === "ls") return await send(ENDPOINT, "GET", args);
    if (sub === "add" || sub === "register") {
      const [embedderName, endpoint] = positional(rest);
      if (!embedderName || !endpoint) usage("usage: arra-cli vector embedders add <name> <endpoint> [--model <name>] [--plugin <name>] [--disabled]");
      return await send(`${ENDPOINT}/register`, "POST", args, {
        name: embedderName, endpoint, model: flag(rest, "--model"), plugin: flag(rest, "--plugin"), ...(rest.includes("--disabled") && { enabled: false }),
      });
    }
    if (sub === "test") return await send(`${ENDPOINT}/${encodeURIComponent(name(rest, "test"))}/test`, "POST", args);
    if (sub === "rm" || sub === "remove" || sub === "unregister") return await send(`${ENDPOINT}/${encodeURIComponent(name(rest, "rm"))}`, "DELETE", args);
    console.error(`unknown vector embedders subcommand: ${sub}`);
    console.error("try: arra-cli vector embedders list|add|test|rm");
    return 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
