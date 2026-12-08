/**
 * Federation interfaces: the polymorphism of "MCP talks to MCP" (docs/memory-federation/SPEC.md).
 * An interface is a named, versioned contract — input fields, output shape, and how answers from several oracles
 * merge. Any MCP tool, local or a paired peer's, can implement one; a caller asks for the interface, not the tool.
 */

/** `arra.<capability>/<major>`: a breaking change is a new major, never an edit of the old one. */
export type InterfaceId = `arra.${string}/${number}`;

/** JSON Schema, the subset MCP tool schemas use. */
export interface JsonSchema { type?: string; properties?: Record<string, JsonSchema & { description?: string }>; required?: string[]; items?: JsonSchema }

/** One oracle's answer to a fan-out call. */
export interface PeerAnswer<O> { peer: string; tool: string; output: O }

export interface ArraInterface<I = unknown, O = unknown, M = unknown> {
  id: InterfaceId;
  summary: string;
  /** What a call sends. A tool implements the interface when it accepts every `required` field here. */
  input: JsonSchema;
  /** What each oracle answers. */
  output: JsonSchema;
  /** Other names a tool may use for an input field (`q` is `query` on oracle_search). Used to match and to map. */
  aliases?: Record<string, string[]>;
  /** Turn one input into this tool's arguments; default: rename each field to the alias the tool accepts. */
  toArgs?: (input: I, toolSchema: JsonSchema) => Record<string, unknown>;
  /** Fold the answers of every oracle that answered into one result. */
  merge: (answers: PeerAnswer<O>[]) => M;
}

/** Identity helper that keeps the generic types; the registry stores the erased form. */
export function defineInterface<I, O, M>(def: ArraInterface<I, O, M>): ArraInterface<I, O, M> { return def; }

/** How a tool came to implement an interface. `declared` = its manifest says so; `guessed` = its input schema fits. */
export type ImplementsHow = 'declared' | 'guessed';

/** `arra.<capability>/<major>`, e.g. arra.search/1 */
export const INTERFACE_ID = /^arra\.[a-z][a-z0-9-]*\/\d+$/;

/** plugin.json `mcpTools[].implements`: absent, or a list of interface ids. */
export function assertInterfaceIds(value: unknown, where: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string' && INTERFACE_ID.test(id))) {
    throw new Error(`${where} must be a list of interface ids like "arra.search/1"`);
  }
}
