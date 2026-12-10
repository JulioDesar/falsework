import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderCommitHook } from "../src/core/commit-hook.js";
import { normalizeManifest } from "../src/core/manifest.js";

let directory: string;

function findShell(): string | null {
  if (spawnSync("sh", ["-c", "exit 0"]).status === 0) {
    return "sh";
  }
  const gitExecPath = spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout?.trim();
  if (!gitExecPath) {
    return null;
  }
  const gitRoot = resolve(gitExecPath, "..", "..", "..");
  return (
    [join(gitRoot, "bin", "sh.exe"), join(gitRoot, "usr", "bin", "sh.exe")].find((candidate) =>
      existsSync(candidate),
    ) ?? null
  );
}

const SHELL = findShell();

function posix(path: string): string {
  return path.replace(/\\/g, "/");
}

async function runHook(message: string, conventions: Record<string, unknown> = {}): Promise<number> {
  const { manifest } = normalizeManifest({ name: "app", conventions });
  const hook = join(directory, `hook-${Math.random().toString(36).slice(2)}`);
  const messageFile = join(directory, "message");
  await writeFile(hook, renderCommitHook(manifest));
  await writeFile(messageFile, message);
  return spawnSync(SHELL ?? "sh", [posix(hook), posix(messageFile)], { encoding: "utf8" }).status ?? -1;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "falsework-hook-"));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe.skipIf(SHELL === null)("commit-msg hook", () => {
  it.each([
    "feat: add invoice export",
    "fix(auth): reject expired refresh tokens",
    "feat(api)!: remove v1 endpoints\n\nBREAKING CHANGE: clients must use v2.",
    "chore(deps): bump vitest to 5.1",
    "docs: explain the rollback procedure\n\nRefs: #42\n",
    "Merge branch 'main' into feature",
    "fixup! feat: add invoice export",
    "feat: add export\n# Please enter the commit message for your changes.\n",
  ])("accepts %j", async (message) => {
    expect(await runHook(message)).toBe(0);
  });

  it.each([
    ["no type", "add invoice export"],
    ["unknown type", "feature: add invoice export"],
    ["uppercase type", "Feat: add invoice export"],
    ["missing space", "feat:add invoice export"],
    ["uppercase subject", "feat: Add invoice export"],
    ["final period", "fix: handle empty carts."],
    ["Portuguese with accents", "feat: adiciona exportação de faturas"],
    ["header too long", `feat: ${"a".repeat(80)}`],
    ["no blank line before body", "feat: add export\nmore details here"],
    ["empty", ""],
  ])("rejects %s", async (_reason, message) => {
    expect(await runHook(message)).toBe(1);
  });

  it("enforces scopes when the project lists them", async () => {
    const conventions = { commits: { scopes: ["api", "web"] } };
    expect(await runHook("feat(api): add endpoint", conventions)).toBe(0);
    expect(await runHook("feat: add endpoint", conventions)).toBe(0);
    expect(await runHook("feat(billing): add endpoint", conventions)).toBe(1);
  });

  it("uses the types configured in project.yaml", async () => {
    const conventions = { commits: { types: ["feat", "fix", "wip"] } };
    expect(await runHook("wip: spike the parser", conventions)).toBe(0);
    expect(await runHook("chore: tidy up", conventions)).toBe(1);
  });

  it("allows non-ASCII when the project language is not English", async () => {
    expect(await runHook("feat: adiciona exportação", { language: "pt-BR" })).toBe(0);
  });
});
