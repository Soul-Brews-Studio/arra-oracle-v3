/**
 * `arra` with a folder, a sentence, a packed file or nothing: an arra of your own. Which one answers says lib/own-arra.ts, what was typed src/own/hear.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { BUILTIN_HELP } from "../../../src/cli/help.ts";
import { hear, placeOf, type Heard } from "../../../src/own/hear.ts";
import { run } from "../../../src/own/run.ts";
import { isPerson, say } from "../../../src/own/say.ts";
import { parseAtFlag } from "../lib/config.ts";
import { makeArra, openArra, whatWentWrong } from "../lib/make-arra.ts";
import { beArra, beNobody } from "../lib/name-arra.ts";
import { otherArra, otherArraSeen } from "../lib/other-arra.ts";
import { arraIn, homeFolder, isOurs, ownRoot } from "../lib/own-arra.ts";
import { listCommands } from "../plugin/registry.ts";

/** With one of these the own arra is made. (`friend` measures with made-up notes.) */
const MAKES = ["read", "take", "tell", "friend"];

/** What is new on a machine that has another arra and none of your own. A bare word is not: `arra src` was an unknown command there, and stays one. */
function isNewThere(heard: Heard, args: string[]): boolean {
  if (heard.do === "read" || heard.do === "one file") return args.some((arg) => /[/~]|^\.{1,2}$/.test(arg));
  return MAKES.includes(heard.do);
}

/**
 * Gives the exit code. Null: this is nothing for an own arra, and cli.ts goes on as it always did.
 * `once`: for a line of the prompt. No prompt follows it, and there is no older command that could be meant.
 */
export async function ownCommand(args: string[], { once = false } = {}): Promise<number | null> {
  if (!once && (args[0]?.startsWith("-") || parseAtFlag() !== undefined)) return null; // an option nobody knows, or a server named for this one command
  try {
    const codes: number[] = [];
    for (const heard of hearAll(args)) {
      const code = await answer(heard, args, once);
      if (code === null) return null;
      codes.push(code);
    }
    return Math.max(...codes);
  } catch (error) { return sayWrong(error); }
}

function sayWrong(error: unknown): number {
  console.error(whatWentWrong(error));
  return 1;
}

/** One thing, or several places: `arra ~/notes ~/work`, and `arra ~/notes/*.md`, of which the shell makes many. There the first file is enough. */
function hearAll(args: string[]): Heard[] {
  const around = { cwd: process.cwd(), home: homeFolder(), commands: [...BUILTIN_HELP, ...listCommands()].map((one) => one.command) };
  const isPlace = (arg: string) => /^(?:~|\.{1,2})?\//.test(arg) || (arg.includes("/") && fs.existsSync(placeOf(arg, around.cwd, around.home)));
  if (args.length < 2 || !args.every(isPlace)) return [hear(args.join(" "), around)];
  const all = args.map((arg) => hear(arg, around)), file = all.find((one) => one.do === "one file");
  return [...all.filter((one) => one.do !== "one file"), ...(file ? [file] : [])];
}

async function answer(heard: Heard, args: string[], once: boolean): Promise<number | null> {
  const root = ownRoot(), found = arraIn(root), arra = found === "unreadable" ? null : found, named = arra ?? { root, apart: !!otherArraSeen() };
  // these need no arra
  if (heard.do === "help") {
    (await import("../../../src/own/help-page.ts")).helpPage(named);
    return 0;
  }
  if (heard.do === "missing" || (heard.do === "tell" && !heard.text)) return run(heard, named);
  if (heard.do === "pack" && heard.at && !arra) {
    await beNobody();
    return run(heard, named);
  }
  openArra(root); // one that is there and cannot be opened ends here
  const none = !arra && !isOurs(root), other = none ? await otherArra() : undefined;
  if (other && !once && !isNewThere(heard, args)) return null; // it answers as it always did
  if (heard.do === "one file") return run(heard, named);
  if (none && !MAKES.includes(heard.do)) {
    await beNobody();
    (await import("../../../src/own/start-page.ts")).startPage(homeFolder());
    return heard.do === "state" ? 0 : 1;
  }
  const own = arra ?? await makeArra(root, say, other);
  if (heard.do === "state" && !once && isPerson()) return converse();
  await beArra(own);
  if (heard.do !== "again") return run(heard, own);
  if (heard.tidy) {
    const tidyCommand: (dataDir: string) => Promise<number> = (await import("../../../src/own/tidy-say.ts")).tidyCommand;
    return tidyCommand(own.dataDir);
  }
  type Again = (dataDir: string, root: string, options?: { back?: boolean; all?: boolean }) => Promise<number>;
  const againCommand: Again = (await import("../../../src/own/again-say.ts")).againCommand; // nobody has opened the index yet: it must be alone with it
  return againCommand(own.dataDir, own.root, { back: heard.back, all: heard.all });
}

/** `arra` alone at a terminal: its page, then a prompt. Every line is worked on by own-line.ts in a process of its own; this one never opens the index. */
async function converse(): Promise<number> {
  const program = [process.execPath, path.join(import.meta.dir, "own-line.ts")];
  const work = async (line: string) => {
    const env = { ...process.env, ARRA_LINE: line }; // not as an argument: those everybody on this machine can read
    try { return await Bun.spawn(program, { env, stdio: ["inherit", "inherit", "inherit"] }).exited; } catch (error) { return sayWrong(error); }
  };
  return (await import("../../../src/own/prompt.ts")).prompt(work);
}

