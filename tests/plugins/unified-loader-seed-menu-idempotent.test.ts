// Booting with the same plugin menu writes nothing. The seeder used to rewrite every plugin row on every boot
// (190,535 audited `update menu_items` by 2026-12-07); a row a person edited (touchedAt) now keeps the edit, as
// route rows already did. Writes are counted with SQLite's total_changes(), so a no-op rewrite shows up too.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";

const tmp = mkdtempSync(join(tmpdir(), "arra-unified-menu-idem-"));
const previous = { db: process.env.ORACLE_DB_PATH, data: process.env.ORACLE_DATA_DIR };
let cleanup: (() => void) | undefined;

afterAll(() => {
  cleanup?.();
  if (previous.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = previous.db;
  if (previous.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = previous.data;
  rmSync(tmp, { recursive: true, force: true });
});

test("the same plugin menu seeded again writes no row; a change still lands; a person's edit is kept", async () => {
  process.env.ORACLE_DATA_DIR = tmp;
  process.env.ORACLE_DB_PATH = join(tmp, "oracle.db");
  const { seedUnifiedPluginMenuItems: seed } = await import("../../src/plugins/unified-loader.ts");
  const dbModule = await import("../../src/db/index.ts");
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  cleanup = () => { dbModule.closeDb(); dbModule.resetDefaultDatabaseForTests(":memory:"); };
  const { db, menuItems, sqlite } = dbModule;
  const writes = () => (sqlite.query("SELECT total_changes() AS n").get() as { n: number }).n;
  const row = () => db.select().from(menuItems).where(eq(menuItems.path, "/brain")).get();
  const item = { plugin: "brain-view", label: "Brain", path: "/brain", group: "memory", order: 3, icon: "brain" };

  await seed([item]);
  expect(row()).toMatchObject({ label: "Brain", groupKey: "memory", position: 3, source: "plugin" });

  const before = writes();
  await seed([item]);
  await seed([item]);
  expect(writes() - before).toBe(0);

  await seed([{ ...item, label: "Brain 2" }]);
  expect(row()?.label).toBe("Brain 2");

  db.update(menuItems).set({ label: "Mine", touchedAt: new Date() }).where(eq(menuItems.path, "/brain")).run();
  await seed([{ ...item, label: "Brain 3" }]);
  expect(row()?.label).toBe("Mine");
});
