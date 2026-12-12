import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleAntigravityHook } from "../src/commands/antigravity-hook.js";
import { handleHook, hook } from "../src/commands/hook.js";
import { createState, saveState, STATE_FILE } from "../src/core/state.js";

describe("hook failure policy", () => {
  let root: string;
  const command = { tool_input: { command: "git status" } };
  const toolCall = { name: "run_command", args: { CommandLine: "git status" } };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-policy-"));
    await saveState(root, createState("production", [], false, new Date()));
    await writeFile(join(root, "project.yaml"), "name: app\n");
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("warns and allows on internal failures in open mode without leaking file contents", async () => {
    await writeFile(join(root, "project.yaml"), "name: [private-value");
    const claude = await handleHook("pre-tool-use", command, root);
    expect(claude).toMatchObject({ exitCode: 0, stdout: "", stderr: expect.stringContaining("fail-open") });
    expect(claude.stderr).not.toContain("private-value");
    const ag = await handleAntigravityHook("pre-tool-use", { workspacePaths: [root], toolCall }, "open");
    expect(JSON.parse(ag.stdout)).toEqual({ decision: "allow" });
    expect(ag.stderr).toContain("fail-open");
    expect(ag.stderr).not.toContain("private-value");
  });

  it.each(["manifest", "state", "missing state"])("blocks tool use on a broken %s in closed mode", async (file) => {
    if (file === "missing state") {
      await rm(join(root, STATE_FILE));
    } else {
      await writeFile(join(root, file === "manifest" ? "project.yaml" : STATE_FILE), "[private-value");
    }
    const claude = await handleHook("pre-tool-use", command, root, "closed");
    expect(claude).toMatchObject({ exitCode: 2, stdout: "", stderr: expect.stringContaining("fail-closed") });
    expect(claude.stderr).not.toContain("private-value");
    const ag = await handleAntigravityHook("pre-tool-use", { cwd: root, toolCall }, "closed");
    expect(ag.exitCode).toBe(0);
    expect(JSON.parse(ag.stdout)).toEqual({ decision: "deny", reason: claude.stderr });
  });

  it("blocks a failed stop once, even if the context cannot load", async () => {
    await writeFile(join(root, STATE_FILE), "{");
    expect((await handleHook("stop", {}, root, "closed")).exitCode).toBe(2);
    expect((await handleHook("stop", { stop_hook_active: true }, root, "closed")).exitCode).toBe(0);
    const ag = await handleAntigravityHook("stop", { cwd: root }, "closed");
    expect(JSON.parse(ag.stdout).decision).toBe("continue");
    const retry = await handleAntigravityHook("stop", { cwd: root, continuationActive: true }, "closed");
    expect(JSON.parse(retry.stdout)).toEqual({});
    expect((await handleHook("stop", {}, root, "open")).exitCode).toBe(0);
    expect(JSON.parse((await handleAntigravityHook("stop", { cwd: root }, "open")).stdout)).toEqual({});
  });

  it("keeps session and chat events non-blocking and ignores unrelated projects", async () => {
    await writeFile(join(root, STATE_FILE), "{");
    for (const event of ["session-start", "user-prompt-submit"]) {
      expect((await handleHook(event, {}, root, "closed")).exitCode).toBe(0);
    }
    for (const event of ["session-start", "pre-invocation"]) {
      expect(JSON.parse((await handleAntigravityHook(event, { cwd: root }, "closed")).stdout)).toEqual({});
    }
    const outside = await handleHook("pre-tool-use", { cwd: tmpdir(), ...command }, root, "closed");
    expect(outside).toEqual({ exitCode: 0, stdout: "", stderr: "" });
  });

  it.each(["open", "closed"] as const)("preserves real guard decisions in %s mode", async (mode) => {
    expect((await handleHook("pre-tool-use", command, root, mode)).exitCode).toBe(0);
    const edit = { tool_input: { file_path: STATE_FILE } };
    expect((await handleHook("pre-tool-use", edit, root, mode)).stderr).toContain("protected");
    const ag = await handleAntigravityHook("pre-tool-use", { cwd: root, toolCall: { name: "search", args: {} } }, mode);
    expect(JSON.parse(ag.stdout)).toEqual({ decision: "allow" });
  });

  it("applies the policy when tool arguments are malformed", async () => {
    expect((await handleHook("pre-tool-use", { tool_input: {} }, root, "closed")).exitCode).toBe(2);
    for (const call of [{ args: [] }, { name: "run_command", args: {} }, { name: "write_file", args: { Path: 42 } }]) {
      const ag = await handleAntigravityHook("pre-tool-use", { cwd: root, toolCall: call }, "closed");
      expect(JSON.parse(ag.stdout).decision).toBe("deny");
    }
    expect((await handleHook("pre-tool-use", {}, root, "open")).exitCode).toBe(0);
  });

  it.each(["", "{", "null", "[]", '"private-value"'])("handles invalid stdin %j for both protocols", async (raw) => {
    vi.spyOn(process, "stdin", "get").mockImplementation(
      () => Readable.from([Buffer.from(raw)]) as typeof process.stdin,
    );
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    expect(await hook("pre-tool-use", root, undefined, "closed")).toBe(2);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("fail-closed"));
    expect(await hook("pre-tool-use", root)).toBe(0);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("fail-open"));
    expect(await hook("antigravity", root, "pre-tool-use", "closed")).toBe(0);
    expect(JSON.parse(String(stdout.mock.calls[0]?.[0])).decision).toBe("deny");
  });
});
