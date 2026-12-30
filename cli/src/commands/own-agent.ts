/** The second program of `arra mcp <folder>` (src/own/agent-front.ts): it has the index open while the agent asks. Typed by nobody. */
import "../lib/first.ts";
import { at } from "../../../src/own/say.ts";
import { Refused } from "../../../src/own/trouble.ts";
import { openArra, whatWentWrong } from "../lib/make-arra.ts";
import { beArra } from "../lib/name-arra.ts";

const [, root = "", ...options] = process.argv.slice(2);
console.log = (...parts: unknown[]) => console.error(...parts);
process.env.ORACLE_LOG_TARGET ??= "stderr";
try {
  const arra = openArra(root);
  if (!arra) throw new Refused(`No arra lives in ${at(root)} any more.`);
  await beArra(arra);
  await (await import("../../../src/own/agent.ts")).serveAgent({ readOnly: options.includes("--read-only") });
} catch (error) {
  console.error(whatWentWrong(error));
  process.exit(1);
}
