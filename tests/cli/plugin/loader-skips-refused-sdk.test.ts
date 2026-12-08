/** A plugin the server refuses (an sdk range it does not satisfy, #3133) is not offered as a CLI command either. */
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { discoverPlugins } from "../../../cli/src/plugin/loader.ts";
import { discoverUnifiedPluginManifests } from "@/plugins/unified-loader.ts";
import { pluginDir } from "@tests/plugins/_fixtures.ts";

const tmp = mkdtempSync(join(tmpdir(), "arra-loader-refused-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

test("discoverPlugins drops a refused unified plugin and keeps the rest", async () => {
  pluginDir(tmp, "wants-future", { sdk: "^9.0.0", host: {}, cli: { command: "future", help: "h" } });
  pluginDir(tmp, "fine-now", { sdk: "^0.2.0", host: {}, cli: { command: "now", help: "h" } });
  const unifiedPlugins = await discoverUnifiedPluginManifests({ dirs: [tmp], warn: () => {} });
  expect(unifiedPlugins.map((p) => [p.manifest.name, Boolean(p.refused)])).toEqual([["wants-future", true], ["fine-now", false]]);
  const result = await discoverPlugins({ unifiedPlugins, userPluginDir: join(tmp, "none"), bundledPluginDir: join(tmp, "none") });
  expect(result.plugins.map((p) => p.manifest.name)).toEqual(["fine-now"]);
});
