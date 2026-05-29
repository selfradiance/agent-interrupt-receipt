import { describe, expect, it } from "vitest";
import {
  normalizeActionPath,
  normalizeActionPaths,
  pathMatchesPattern
} from "../src/match.js";

describe("path matching", () => {
  it("exact path match works", () => {
    expect(pathMatchesPattern("README.md", "./README.md")).toBe(true);
    expect(pathMatchesPattern("README.md", "docs/README.md")).toBe(false);
  });

  it("/** prefix path match works", () => {
    expect(pathMatchesPattern("src/**", "src/cli.ts")).toBe(true);
    expect(pathMatchesPattern("src/**", "src/lib/evaluator.ts")).toBe(true);
    expect(pathMatchesPattern("src/**", "tests/evaluator.test.ts")).toBe(false);
  });

  it("normalizes simple relative paths", () => {
    expect(normalizeActionPath("./src/../README.md")).toBe("README.md");
    expect(normalizeActionPaths({ path: "README.md", paths: ["./README.md", "src\\cli.ts"] })).toEqual([
      "README.md",
      "src/cli.ts"
    ]);
  });

  it("rejects unsupported globbing beyond /**", () => {
    expect(() => pathMatchesPattern("src/*.ts", "src/cli.ts")).toThrow(/Only \/\*\* prefix/);
  });

  it("absolute/rooted paths are rejected", () => {
    expect(() => normalizeActionPath("/tmp/README.md")).toThrow(/relative and project-local/);
    expect(() => normalizeActionPath("\\\\server\\share\\README.md")).toThrow(
      /relative and project-local/
    );
    expect(() => normalizeActionPath("\\README.md")).toThrow(/relative and project-local/);
  });
});
