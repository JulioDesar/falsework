import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exitCriteria } from "../src/checks/exit-criteria.js";
import { init } from "../src/commands/init.js";
import { slice, slicePath, specFile } from "../src/commands/slice.js";
import { loadContext } from "../src/core/context.js";
import { saveState } from "../src/core/state.js";
import { captureOutput } from "../src/core/ui.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };

function run(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

describe("slices", () => {
  let base: string;
  let root: string;

  beforeEach(async () => {
    vi.stubEnv("GIT_AUTHOR_NAME", "Test");
    vi.stubEnv("GIT_AUTHOR_EMAIL", "test@example.com");
    vi.stubEnv("GIT_COMMITTER_NAME", "Test");
    vi.stubEnv("GIT_COMMITTER_EMAIL", "test@example.com");
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    base = await mkdtemp(join(tmpdir(), "falsework-slices-"));
    root = join(base, "shop");
    await mkdir(root);
    run(root, "init", "-q", "-b", "main");
    await init({ directory: root, name: "shop", yes: true }, prompter);
    await writeFile(join(root, ".env"), "API_KEY=local\n");
    run(root, "add", "-A");
    run(root, "commit", "-q", "-m", "chore: initialize project");
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(base, { recursive: true, force: true });
  });

  async function moveTo(stage: "foundation" | "delivery"): Promise<void> {
    const context = await loadContext(root);
    context.state.stage = stage;
    await saveState(root, context.state);
    const manifest = join(root, "project.yaml");
    await writeFile(manifest, (await readFile(manifest, "utf8")).replace(/\bTBD\b/g, "n/a"));
    run(root, "commit", "-q", "-am", `chore: enter ${stage}`);
  }

  async function setEnvFiles(files: string[]): Promise<void> {
    const path = join(root, "project.yaml");
    const text = await readFile(path, "utf8");
    await writeFile(path, text.replace("copyEnvFiles: []", `copyEnvFiles: ${JSON.stringify(files)}`));
  }

  const options = (action: string, name?: string, merge = false) => ({
    directory: root,
    action,
    name,
    merge,
    runCommands: false,
  });

  it("refuses to start before foundation", async () => {
    await expect(slice(options("start", "export"))).rejects.toThrow(/foundation phase/);
  });

  it("runs a slice from start to merge", async () => {
    await moveTo("delivery");
    expect(await slice(options("start", "PDF Export"))).toBe(0);

    const worktree = slicePath(root, "pdf-export");
    expect(run(worktree, "branch", "--show-current")).toBe("slice/pdf-export");
    expect(existsSync(join(worktree, ".env"))).toBe(false);
    expect(existsSync(join(worktree, specFile("pdf-export")))).toBe(true);

    const pending = await exitCriteria(await loadContext(root), "delivery", { runCommands: false });
    expect(pending.find((entry) => entry.id === "slices")?.status).toBe("pending");

    expect(await slice(options("finish", "pdf-export"))).toBe(1);

    const spec = join(worktree, specFile("pdf-export"));
    await writeFile(spec, (await readFile(spec, "utf8")).replace(/<!--\s*fill:[\s\S]*?-->/g, "Done."));
    await mkdir(join(worktree, "src"), { recursive: true });
    await writeFile(join(worktree, "src", "export.ts"), 'export const format = "pdf";\n');
    run(worktree, "add", "-A");
    expect(() => run(worktree, "commit", "-q", "-m", "adiciona exportação")).toThrow();
    run(worktree, "commit", "-q", "-m", "feat(export): add pdf export");

    expect(await slice(options("finish", "pdf-export"))).toBe(0);
    expect(run(root, "branch", "--show-current")).toBe("main");
    expect(existsSync(join(root, "src", "export.ts"))).toBe(false);

    expect(await slice(options("finish", "pdf-export", true))).toBe(0);
    expect(existsSync(join(root, "src", "export.ts"))).toBe(true);
    expect(existsSync(worktree)).toBe(false);
    expect(run(root, "branch", "--list", "slice/*")).toBe("");
    expect(run(root, "log", "-1", "--format=%s")).toBe("Merge branch 'slice/pdf-export'");
  });

  it("copies only explicitly selected local files and reports names without values", async () => {
    await setEnvFiles([".env", ".env.test.local", ".env.missing"]);
    await moveTo("foundation");
    await writeFile(join(root, ".env.test.local"), "TEST_KEY=private-value\n");
    await writeFile(join(root, ".env.production"), "PROD_KEY=private-value\n");
    const { output, value } = await captureOutput(() => slice(options("start", "local")));
    const worktree = slicePath(root, "local");
    expect(value).toBe(0);
    expect(await readFile(join(worktree, ".env"), "utf8")).toBe("API_KEY=local\n");
    expect(await readFile(join(worktree, ".env.test.local"), "utf8")).toBe("TEST_KEY=private-value\n");
    expect(existsSync(join(worktree, ".env.production"))).toBe(false);
    expect(existsSync(join(worktree, ".env.missing"))).toBe(false);
    expect(output).toContain("Copied local config: .env.test.local");
    expect(output).toContain("Skipped .env.missing");
    expect(output).not.toContain("private-value");
  });

  it("skips files unless Git ignores them in both worktrees and preserves tracked files", async () => {
    await setEnvFiles([".env.main", ".env.slice", ".env.tracked"]);
    await appendFile(join(root, ".gitignore"), "\n!.env.slice\n");
    await writeFile(join(root, ".env.tracked"), "placeholder\n");
    run(root, "add", "-f", ".env.tracked");
    await moveTo("foundation");
    await appendFile(join(root, ".gitignore"), ".env.slice\n!.env.main\n");
    for (const file of [".env.main", ".env.slice", ".env.tracked"]) {
      await writeFile(join(root, file), "private-value\n");
    }
    expect(await slice(options("start", "ignored"))).toBe(0);
    const worktree = slicePath(root, "ignored");
    expect(existsSync(join(worktree, ".env.main"))).toBe(false);
    expect(existsSync(join(worktree, ".env.slice"))).toBe(false);
    expect((await readFile(join(worktree, ".env.tracked"), "utf8")).trim()).toBe("placeholder");
  });

  it("skips directories and symbolic links", async () => {
    await setEnvFiles([".env.directory", ".env.link"]);
    await moveTo("foundation");
    await mkdir(join(root, ".env.directory"));
    const windows = process.platform === "win32";
    await symlink(windows ? root : join(root, ".env"), join(root, ".env.link"), windows ? "junction" : "file");
    const { output } = await captureOutput(() => slice(options("start", "links")));
    const worktree = slicePath(root, "links");
    expect(existsSync(join(worktree, ".env.directory"))).toBe(false);
    expect(existsSync(join(worktree, ".env.link"))).toBe(false);
    expect(output).toContain("Skipped .env.link");
  });

  it("rejects invalid names before creating the branch or worktree", async () => {
    await moveTo("foundation");
    await setEnvFiles([".env", ".env.*"]);
    await expect(slice(options("start", "invalid"))).rejects.toThrow(/slices.copyEnvFiles/);
    expect(existsSync(slicePath(root, "invalid"))).toBe(false);
    expect(run(root, "branch", "--list", "slice/*")).toBe("");
  });

  it("does not finish a slice with uncommitted work", async () => {
    await moveTo("foundation");
    await slice(options("start", "search"));
    const worktree = slicePath(root, "search");
    await writeFile(join(worktree, "notes.md"), "draft\n");
    expect(await slice(options("finish", "search", true))).toBe(1);
    expect(existsSync(worktree)).toBe(true);
  });

  it("refuses slice commands from inside a slice", async () => {
    await moveTo("foundation");
    await slice(options("start", "auth"));
    await expect(slice({ ...options("list"), directory: slicePath(root, "auth") })).rejects.toThrow(/main worktree/);
  });
});
