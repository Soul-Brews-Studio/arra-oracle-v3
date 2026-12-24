/** One line of the prompt (src/own/prompt.ts), in a process of its own. It is always for your own arra: an older command is typed in the shell. */
import "../lib/first.ts";
import { ownCommand } from "./own.ts";

process.exit(await ownCommand([process.argv[2] ?? ""], { once: true }) ?? 1);
