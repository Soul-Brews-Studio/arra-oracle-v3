import { describe, expect, test } from "bun:test";
import { sortPluginsByDependencies } from "@/plugins/dependency-resolver.ts";
import { loaded } from "./_dependency-fixture.ts";

describe("sortPluginsByDependencies", () => {
  test("a plugin whose dependency is missing stays in the list, degraded with the reason", () => {
    const warnings: string[] = [];
    const sorted = sortPluginsByDependencies([loaded("app", ["missing"])], {
      warn: (message) => warnings.push(message),
    });

    expect(sorted.map((plugin) => plugin.manifest.name)).toEqual(["app"]);
    expect(sorted[0].refused).toContain('missing dependency "missing"');
    expect(warnings).toEqual([`[unified-plugin] /plugins/app: ${sorted[0].refused}; it will not run`]);
  });
});
