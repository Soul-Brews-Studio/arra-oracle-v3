import { readFile } from "fs/promises";
import { createDatabase, oracleDocuments, type DatabaseConnection } from "@/db/index.ts";
import { isDateOnly } from "@/content-types/said-at.ts";
import type { Database } from "bun:sqlite";
import { REPO_ROOT } from "@/config.ts";
import { groundReader } from "@/middleware/private-ground.ts";
import { isPrivateSpace, privateSpaces } from "@/middleware/private-spaces.ts";
import { canonicalSpaceId } from "@/middleware/space-id.ts";
import { learningRealLocation } from "@/routes/learn/safety.ts";
import { sourceFileClaimedElsewhere } from "@/tools/read-owner.ts";

export interface DataImportOptions {
  format: "json";
  inFile?: string;
}

type OracleDocumentInsert = typeof oracleDocuments.$inferInsert;
type OracleDocumentRow = typeof oracleDocuments.$inferSelect;

function printHelp(): void {
  console.log("arra-cli import --format json [--in file]\n");
  console.log("Imports vault data as JSON from stdin, or from --in when provided.");
  console.log("\nFlags:");
  console.log("  --format json       input format (required value: json)");
  console.log("  --in <file>         read import JSON from a file instead of stdin");
  console.log("  --help, -h          show this help");
}

function readValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index >= 0) {
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`missing value for ${flag}`);
    return value;
  }
  const prefix = `${flag}=`;
  const value = args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (value === "") throw new Error(`missing value for ${flag}`);
  return value;
}

function consumeFlag(args: string[], flag: string, consumed: Set<number>): void {
  const index = args.indexOf(flag);
  if (index >= 0) {
    consumed.add(index);
    consumed.add(index + 1);
  }
  const prefix = `${flag}=`;
  const inline = args.findIndex((arg) => arg.startsWith(prefix));
  if (inline >= 0) consumed.add(inline);
}

export function parseImportOptions(args: string[]): DataImportOptions {
  const consumed = new Set<number>();
  const format = readValue(args, "--format") ?? "json";
  consumeFlag(args, "--format", consumed);
  if (format !== "json") throw new Error(`unsupported format: ${format}`);
  const inFile = readValue(args, "--in");
  consumeFlag(args, "--in", consumed);
  const unknown = args.find((_, index) => !consumed.has(index));
  if (unknown) throw new Error(`unknown import option: ${unknown}`);
  return inFile ? { format, inFile } : { format };
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`invalid ${label}`);
  }
  return value as Record<string, unknown>;
}

function requiredString(row: Record<string, unknown>, key: string): string {
  if (typeof row[key] !== "string") throw new Error(`document.${key} must be string`);
  return row[key];
}

function requiredNumber(row: Record<string, unknown>, key: string): number {
  if (typeof row[key] !== "number") throw new Error(`document.${key} must be number`);
  return row[key];
}

function optionalString(row: Record<string, unknown>, key: string): string | null {
  if (row[key] == null) return null;
  if (typeof row[key] !== "string") throw new Error(`document.${key} must be string or null`);
  return row[key];
}

function optionalNumber(row: Record<string, unknown>, key: string): number | null {
  if (row[key] == null) return null;
  if (typeof row[key] !== "number") throw new Error(`document.${key} must be number or null`);
  return row[key];
}

function parseDocument(value: unknown): OracleDocumentInsert {
  const row = asRecord(value, "document");
  return {
    id: requiredString(row, "id"),
    tenantId: optionalString(row, "tenantId") ?? "default",
    type: requiredString(row, "type"),
    sourceFile: requiredString(row, "sourceFile"),
    concepts: requiredString(row, "concepts"),
    createdAt: requiredNumber(row, "createdAt"),
    updatedAt: requiredNumber(row, "updatedAt"),
    indexedAt: requiredNumber(row, "indexedAt"),
    validTime: optionalNumber(row, "validTime"),
    supersededBy: optionalString(row, "supersededBy"),
    supersededAt: optionalNumber(row, "supersededAt"),
    supersededReason: optionalString(row, "supersededReason"),
    origin: optionalString(row, "origin"),
    project: optionalString(row, "project"),
    createdBy: optionalString(row, "createdBy"),
    usageCount: optionalNumber(row, "usageCount") ?? 0,
    lastAccessedAt: optionalNumber(row, "lastAccessedAt"),
    tier: optionalString(row, "tier") ?? "learning", // exports from before 0050 have none
    previousTier: optionalString(row, "previousTier"),
    archivedAt: optionalNumber(row, "archivedAt"),
    saidBy: optionalString(row, "saidBy"), postedBy: optionalString(row, "postedBy"), machine: optionalString(row, "machine"),
    saidAt: typeof row.saidAt === "string" && isDateOnly(row.saidAt) ? row.saidAt : optionalNumber(row, "saidAt"), // a date with no time is text (#3432)
    room: optionalString(row, "room"), sourceKind: optionalString(row, "sourceKind"), // exports from before 0055 have none
  };
}

export function parseVaultJsonExport(input: string): OracleDocumentInsert[] {
  const payload = asRecord(JSON.parse(input), "export payload");
  if (payload.format !== "json" || payload.version !== 1) throw new Error("unsupported export payload");
  const tables = asRecord(payload.tables, "export tables");
  if (!Array.isArray(tables.oracleDocuments)) throw new Error("missing oracleDocuments table");
  return tables.oracleDocuments.map(parseDocument);
}

function updateSet(row: OracleDocumentInsert): Omit<OracleDocumentRow, "id"> {
  return {
    tenantId: row.tenantId ?? "default",
    type: row.type,
    sourceFile: row.sourceFile,
    concepts: row.concepts,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    indexedAt: row.indexedAt,
    validTime: row.validTime ?? null,
    supersededBy: row.supersededBy ?? null,
    supersededAt: row.supersededAt ?? null,
    supersededReason: row.supersededReason ?? null,
    origin: row.origin ?? null,
    project: row.project ?? null,
    createdBy: row.createdBy ?? null,
    usageCount: row.usageCount ?? 0,
    lastAccessedAt: row.lastAccessedAt ?? null,
    tier: row.tier ?? "learning",
    previousTier: row.previousTier ?? null,
    archivedAt: row.archivedAt ?? null,
    saidBy: row.saidBy ?? null, postedBy: row.postedBy ?? null, machine: row.machine ?? null,
    saidAt: row.saidAt ?? null, room: row.room ?? null, sourceKind: row.sourceKind ?? null,
    indexHash: null, // an imported row is legacy to the indexer: its next re-read compares and stamps (src/indexer/skip-unchanged.ts)
  };
}

/**
 * Rows this import leaves out, asked of the database as it was before: another space holds the id and one of the two is private, or a
 * private space's row that is new here names a file somebody else has a row on. Taken in, it would close that file to its owner.
 */
function notToTake(connection: DatabaseConnection, rows: OracleDocumentInsert[]): Set<OracleDocumentInsert> {
  const out = new Set<OracleDocumentInsert>(), sqlite = (connection.db as unknown as { $client: Database }).$client, groundOf = groundReader([REPO_ROOT]);
  const taken = (file: string, space: string) => groundOf(file) !== space && sourceFileClaimedElsewhere(sqlite, file, learningRealLocation(file), [REPO_ROOT], space);
  if (privateSpaces().size === 0) return out;
  const held = sqlite.query("SELECT COALESCE(tenant_id, 'default') AS space FROM oracle_documents WHERE id = ?");
  for (const row of rows) {
    const space = canonicalSpaceId(row.tenantId ?? "default"), known = held.get(row.id) as { space: string } | null, holder = known && canonicalSpaceId(known.space);
    if (holder ? holder !== space && (isPrivateSpace(space) || isPrivateSpace(holder)) : isPrivateSpace(space) && taken(row.sourceFile, space)) out.add(row);
  }
  return out;
}

export function importVaultDocuments(connection: DatabaseConnection, all: OracleDocumentInsert[]): number {
  const refused = notToTake(connection, all), rows = all.filter((row) => !refused.has(row));
  for (const row of rows) {
    connection.db.insert(oracleDocuments)
      .values(row)
      .onConflictDoUpdate({ target: oracleDocuments.id, set: updateSet(row) })
      .run();
  }
  return rows.length;
}

async function readInput(inFile?: string): Promise<string> {
  if (inFile) return await readFile(inFile, "utf8");
  return await new Response(Bun.stdin.stream()).text();
}

export async function importCommand(args: string[]): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return 0;
  }

  let connection: DatabaseConnection | undefined;
  try {
    const options = parseImportOptions(args);
    const rows = parseVaultJsonExport(await readInput(options.inFile));
    connection = createDatabase();
    const imported = importVaultDocuments(connection, rows);
    const left = rows.length - imported;
    process.stdout.write(JSON.stringify({ imported, ...(left ? { left } : {}) }, null, 2) + "\n");
    if (left) console.error(`${left} row(s) left out: another space has the id or the file, and a private space is one of the two`);
    return left ? 1 : 0;
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  } finally {
    connection?.storage.close();
  }
}
