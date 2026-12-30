/** One line of the prompt (src/own/prompt.ts), in a process of its own. It is always for your own arra: an older command is typed in the shell. */
import "../lib/first.ts";
import { ownCommand } from "./own.ts";

const line = process.env.ARRA_LINE ?? "";
delete process.env.ARRA_LINE;
process.exit(await ownCommand([line], { once: true }) ?? 1);
