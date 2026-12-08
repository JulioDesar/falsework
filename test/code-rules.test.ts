import { describe, expect, it } from "vitest";
import { analyzeSource, looksLikeCode } from "../src/checks/code-rules.js";

describe("looksLikeCode", () => {
  it.each([
    "const total = price * quantity;",
    "return user.id;",
    "console.log(result)",
    "if (isReady) {",
    "}",
    "} else {",
    "total = 3",
    'import { readFile } from "node:fs";',
    "def handler(event):",
  ])("flags %s", (text) => {
    expect(looksLikeCode(text)).toBe(true);
  });

  it.each([
    "Retries are capped because the provider bans clients above 10 rps",
    "See https://github.com/org/repo/issues/42",
    "Required by LGPD art. 18",
    "default = the value used by the bank when nothing is sent",
    "",
  ])("accepts prose: %s", (text) => {
    expect(looksLikeCode(text)).toBe(false);
  });
});

describe("analyzeSource", () => {
  it("finds commented-out code and unreferenced TODOs in TypeScript", () => {
    const source = [
      'const url = "https://example.com";',
      "// const old = legacy();",
      "// TODO fix this",
      "// TODO(#12) remove after migration",
      "/* eslint-disable no-console */",
      "export const value = 1;",
    ].join("\n");
    const findings = analyzeSource(source, "src/a.ts");
    expect(findings?.commentedCode).toEqual([2]);
    expect(findings?.unreferencedTasks).toEqual([3]);
    expect(findings?.commentLines).toBe(3);
  });

  it("ignores comment markers inside strings", () => {
    const findings = analyzeSource('const pattern = "a // b /* c */";\nconst hash = "#";', "src/a.ts");
    expect(findings?.commentLines).toBe(0);
  });

  it("tracks block comments across lines", () => {
    const source = ["/**", " * Retries are capped by the provider.", " */", "export const retries = 3;"].join("\n");
    const findings = analyzeSource(source, "src/a.ts");
    expect(findings?.commentLines).toBe(1);
    expect(findings?.commentedCode).toEqual([]);
  });

  it("flags non-ASCII identifiers but not non-ASCII strings or comments", () => {
    const source = ['const greeting = "olá";', "// explicação do motivo", "const preço = 10;"].join("\n");
    expect(analyzeSource(source, "src/a.ts")?.nonAsciiCode).toEqual([3]);
  });

  it("handles Python comments and docstrings", () => {
    const source = ['"""Module docstring with # inside."""', "# x = compute()", "value = 1  # why: legacy API"].join(
      "\n",
    );
    const findings = analyzeSource(source, "app/main.py");
    expect(findings?.commentedCode).toEqual([2]);
    expect(findings?.commentLines).toBe(2);
  });

  it("treats tool directives and shebangs as non-comments", () => {
    const source = ["#!/usr/bin/env python", "# noqa: E501", "print('ok')"].join("\n");
    expect(analyzeSource(source, "tool.py")?.commentLines).toBe(0);
  });

  it("returns null for unknown file types", () => {
    expect(analyzeSource("anything", "README.md")).toBeNull();
  });
});
