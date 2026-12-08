import { describe, expect, test } from "bun:test";
import { sortPluginsByDependencies } from "@/plugins/dependency-resolver.ts";
import { loaded } from "./_dependency-fixture.ts";

describe("sortPluginsByDependencies", () => {
  test("a cycle is reported and both plugins are refused", () => {
    const warnings: string[] = [];
    const sorted = sortPluginsByDependencies([loaded("a", ["b"]), loaded("b", ["a"])], {
      warn: (message) => warnings.push(message),
    });

    expect(sorted.map((plugin) => plugin.manifest.name)).toEqual(["b", "a"]);
    expect(sorted.map((plugin) => plugin.refused)).toEqual(["dependency cycle: b -> a -> b", "dependency cycle: a -> b -> a"]);
    expect(warnings).toHaveLength(2);
  });
});
