import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleHook } from "../src/commands/hook.js";
import { init } from "../src/commands/init.js";
import { agentHooksInstalled, hookCommand, mergeSettings, removeFromSettings } from "../src/core/agent-hooks.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };

describe("hook command", () => {
  it("uses npx for published installs and the local build otherwise", () => {
    expect(hookCommand("stop", "/home/u/.npm/_npx/abc/node_modules/@falsework/cli/dist/cli.js")).toMatch(
      /^npx --yes @falsework\/cli@[\d.]+ hook stop$/,
    );
    expect(hookCommand("stop", "C:/Users/cesar/Projetos/falsework/dist/cli.js")).toBe(
      'node "C:/Users/cesar/Projetos/falsework/dist/cli.js" hook stop',
    );
  });

  it("recognizes and removes local hook commands", () => {
    const local = {
      hooks: { Stop: [{ hooks: [{ type: "command", command: 'node "C:/dev/falsework/dist/cli.js" hook stop' }] }] },
    };
    expect(removeFromSettings(JSON.stringify(local))).toBeNull();
  });
});

describe("settings merge", () => {
  it("keeps the user's own settings and hooks", () => {
    const own = {
      permissions: { allow: ["Bash(npm test)"] },
      hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "./mine.sh" }] }] },
    };
    const merged = JSON.parse(mergeSettings(JSON.stringify(own)));
    expect(merged.permissions).toEqual(own.permissions);
    expect(merged.hooks.PreToolUse).toHaveLength(2);
    expect(merged.hooks.Stop).toHaveLength(1);
    expect(mergeSettings(JSON.stringify(merged))).toBe(mergeSettings(JSON.stringify(own)));

    const removed = JSON.parse(removeFromSettings(JSON.stringify(merged)) ?? "{}");
    expect(removed).toEqual(own);
  });

  it("returns null when nothing else is left", () => {
    expect(removeFromSettings(mergeSettings(null))).toBeNull();
  });
});

describe("hook events", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-hooks-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await init({ directory: root, name: "hooked", yes: true }, prompter);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("installs the hooks in .claude/settings.json", async () => {
    expect(await agentHooksInstalled(root, "closed")).toBe(true);
    const settings = await readFile(join(root, ".claude", "settings.json"), "utf8");
    expect(settings).toContain("hook pre-tool-use");
  });

  it("injects the current phase at session start", async () => {
    const outcome = await handleHook("session-start", { cwd: root, source: "startup" }, root);
    const context = JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext as string;
    expect(outcome.exitCode).toBe(0);
    expect(context).toContain("Current phase: Discovery");
    expect(context).toContain(".falsework/phases/discovery.md");
    expect(context).toContain("docs/product.md is complete");
  });

  it("blocks protected edits and human-only commands", async () => {
    const edit = await handleHook(
      "pre-tool-use",
      { cwd: root, tool_name: "Write", tool_input: { file_path: join(root, ".falsework", "state.json") } },
      root,
    );
    expect(edit.exitCode).toBe(2);
    expect(edit.stderr).toMatch(/protected/);

    const early = await handleHook(
      "pre-tool-use",
      { cwd: root, tool_name: "Write", tool_input: { file_path: join(root, "src", "index.ts") } },
      root,
    );
    expect(early.exitCode).toBe(2);

    const advance = await handleHook(
      "pre-tool-use",
      { cwd: root, tool_name: "Bash", tool_input: { command: "npx @falsework/cli advance" } },
      root,
    );
    expect(advance.exitCode).toBe(2);

    const docs = await handleHook(
      "pre-tool-use",
      { cwd: root, tool_name: "Edit", tool_input: { file_path: join(root, "docs", "product.md") } },
      root,
    );
    expect(docs.exitCode).toBe(0);
  });

  it("refuses to stop while rules fail, once", async () => {
    expect((await handleHook("stop", { cwd: root, stop_hook_active: false }, root)).exitCode).toBe(0);

    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "index.ts"), "export const early = true;\n");
    const blocked = await handleHook("stop", { cwd: root, stop_hook_active: false }, root);
    expect(blocked.exitCode).toBe(2);
    expect(blocked.stderr).toContain("src/index.ts exists during discovery");

    expect((await handleHook("stop", { cwd: root, stop_hook_active: true }, root)).exitCode).toBe(0);
  });

  it("finds the project from a subdirectory and ignores other folders", async () => {
    await mkdir(join(root, "docs", "deep"), { recursive: true });
    const nested = await handleHook(
      "pre-tool-use",
      { cwd: join(root, "docs", "deep"), tool_input: { command: "falsework advance" } },
      root,
    );
    expect(nested.exitCode).toBe(2);
    expect((await handleHook("stop", { cwd: tmpdir() }, tmpdir())).exitCode).toBe(0);
  });

  it("fails the agent-files rule when hooks are removed", async () => {
    await writeFile(join(root, ".claude", "settings.json"), "{}\n");
    expect(await agentHooksInstalled(root, "closed")).toBe(false);
  });
});
