import { spawnSync } from "node:child_process";
import { FalseworkError } from "./errors.js";

export interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export function git(cwd: string, args: string[]): GitResult {
  const run = spawnSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });
  return { ok: run.status === 0, stdout: (run.stdout ?? "").trim(), stderr: (run.stderr ?? "").trim() };
}

export function gitOrThrow(cwd: string, args: string[]): string {
  const result = git(cwd, args);
  if (!result.ok) {
    throw new FalseworkError(`git ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

export function isGitRepository(cwd: string): boolean {
  return git(cwd, ["rev-parse", "--is-inside-work-tree"]).stdout === "true";
}

export function currentBranch(cwd: string): string {
  return git(cwd, ["branch", "--show-current"]).stdout;
}

export function hasUncommittedChanges(cwd: string): boolean {
  return git(cwd, ["status", "--porcelain"]).stdout !== "";
}

export interface Worktree {
  path: string;
  branch: string;
}

export function listWorktrees(cwd: string): Worktree[] {
  const output = git(cwd, ["worktree", "list", "--porcelain"]).stdout;
  return output
    .split(/\n\n+/)
    .map((block) => {
      const path = /^worktree (.+)$/m.exec(block)?.[1] ?? "";
      const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? "";
      return { path, branch };
    })
    .filter((worktree) => worktree.path !== "");
}
