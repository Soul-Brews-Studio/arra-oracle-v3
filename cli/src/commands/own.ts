/**
 * `arra` with a folder, a sentence, a packed file or nothing: an arra of your own (cli/src/lib/own-arra.ts says which one). Null: not for it, the program goes on
 * as it always did. Config is read once at import, so when the environment does not name this arra yet the program runs itself once more with it named.
 */
import fs from "node:fs";
import path from "node:path";
import { hear } from "../../../src/own/hear.ts";
import { at, count, isPerson, say, typed } from "../../../src/own/say.ts";
import { resolveOracleApiBase } from "../lib/config.ts";
import { homeFolder, nearestArra, ownRoot, otherArra } from "../lib/own-arra.ts";

/** This program, run once more. */
const once = (args: string[], env: Record<string, string> = {}) => Bun.spawn([process.execPath, process.argv[1]!, ...args], { stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, ...env } }).exited;

export async function ownCommand(args: string[]): Promise<number | null> {
  const server = resolveOracleApiBase(); // --at, ORACLE_API or a project's file names a server: that one is meant
  if (server.source === "ORACLE_API" || server.source === "--at" || server.source === "project") return null;
  const heard = hear(args.join(" ")), root = ownRoot(), own = nearestArra(process.cwd()) ?? nearestArra(root);
  if (heard.do === "pack" && heard.at) return (await import("../../../src/own/run.ts")).run(heard); // a folder is packed as it lies there: no arra is needed for it, none is asked
  if (!own) {
    const other = await otherArra();
    if (heard.do === "missing") { say(`There is no ${at(heard.at)}.`); return 1; }
    if (!["read", "take"].includes(heard.do) && !(heard.do === "tell" && !other)) {
      if (other) return null; // this machine's arra answers as it always did
      const { helpPage, startPage } = await import("../../../src/own/start-page.ts");
      return heard.do === "help" ? helpPage() : startPage();
    }
    fs.mkdirSync(path.join(root, ".arra"), { recursive: true });
    fs.writeFileSync(path.join(root, ".arra", "arra.json"), `${JSON.stringify({ version: 1, name: "arra", createdAt: new Date().toISOString(), vaults: [], folders: [root], ...(other ? { apart: true } : {}) }, null, 2)}\n`, { flag: "wx" });
    say(`I live in ${at(root)}: what you tell me is kept there. Your folders are only read.`);
    if (other) say(`(This machine has another arra, ${other}. It stays as it is, and so do its commands.)`);
  }
  const place = own ?? nearestArra(root)!;
  if (process.env.ORACLE_DATA_DIR !== place.dataDir || process.env.ORACLE_REPO_ROOT !== place.root) {
    return once(process.argv.slice(2), { ORACLE_DATA_DIR: place.dataDir, ORACLE_REPO_ROOT: place.root, ORACLE_DB_PATH: "", DATABASE_URL: "", NEO_ARRA_API: "" });
  }
  if (heard.do === "again") return (await import("../../../src/own/again-say.ts")).againCommand(place.dataDir, place.root);
  const { run, promptLoop } = await import("../../../src/own/run.ts");
  let code: number;
  try { code = await run(heard); } catch (error) {
    if (!/malformed|not a database|journal_mode|disk image/i.test(String(error))) throw error;
    say(`My index is damaged. Your notes are files and are not touched. To make it anew: arra again`); return 1;
  }
  const speaks = isPerson() && ["state", "read", "take", "friend"].includes(heard.do);
  if (speaks && await promptLoop() === "again") { // it puts the index aside, so nobody may have it open, this window neither
    (await import("../../../src/db/index.ts")).closeDb(); Bun.gc(true);
    await once(["again"]);
    return once([]);
  }
  return code;
}
export { count, homeFolder, typed };
