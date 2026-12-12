import { constants, open, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { commandsPass, documentComplete } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import { hasFailures, result, type CheckResult } from "../checks/result.js";
import { slugify } from "../core/adr.js";
import { CLI, loadContext, type ProjectContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { exists, writeText } from "../core/fs.js";
import {
  currentBranch,
  git,
  gitOrThrow,
  hasUncommittedChanges,
  isGitRepository,
  listWorktrees,
  type Worktree,
} from "../core/git.js";
import { meaningful } from "../core/manifest.js";
import { isPast } from "../core/phases.js";
import { heading, print, style } from "../core/ui.js";
import { printResults } from "./report.js";

export const SLICE_PREFIX = "slice/";

export interface SliceOptions {
  directory: string;
  action: string | undefined;
  name: string | undefined;
  merge: boolean;
  runCommands: boolean;
  confirm?: (message: string) => Promise<boolean>;
}

export function slicePath(root: string, name: string): string {
  return join(dirname(root), `${basename(root)}-slices`, name);
}

export function specFile(name: string): string {
  return `docs/slices/${name}.md`;
}

function renderSpec(name: string, date: string): string {
  return `# Slice: ${name}

Branch \`${SLICE_PREFIX}${name}\`, started ${date}.

## Goal

<!-- fill: What a user can do after this slice, in one or two sentences. -->

## Acceptance criteria

<!-- fill: Observable behaviors as a list. Each one is covered by a test. -->

## Files expected to change

<!-- fill: Files you plan to create or modify. Keep the list short; split the slice if it grows. -->

## Summary for the human

<!-- fill: Written at the end: what changed, where, why, and anything risky to review. -->
`;
}

function requireMainWorktree(context: ProjectContext): string {
  if (!isGitRepository(context.root)) {
    throw new FalseworkError("Slices need a git repository. Run `git init` and commit first.");
  }
  const branch = currentBranch(context.root);
  if (branch.startsWith(SLICE_PREFIX)) {
    throw new FalseworkError(`Run slice commands from the main worktree, not from ${branch}.`);
  }
  if (branch === "") {
    throw new FalseworkError("The main worktree is not on a branch. Check out your main branch first.");
  }
  return branch;
}

function requireName(name: string | undefined): string {
  const slug = slugify(name ?? "");
  if (slug === "") {
    throw new FalseworkError(`Name the slice: ${CLI} slice start <name>`);
  }
  return slug;
}

async function copyEnvFile(from: string, to: string, name: string): Promise<void> {
  if (![from, to].every((root) => git(root, ["check-ignore", "-q", "--", name]).ok)) {
    print(style.yellow(`  Skipped ${name}. Git must ignore it in both worktrees.`));
    return;
  }
  const source = await open(join(from, name), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    await writeFile(join(to, name), await source.readFile(), { flag: "wx", mode: 0o600 });
  } finally {
    await source.close();
  }
  print(`  Copied local config: ${name}`);
}

async function copyLocalEnvironment(context: ProjectContext, to: string): Promise<void> {
  const names = context.manifest.slices.copyEnvFiles;
  if (names.length === 0) {
    return;
  }
  const entries = await readdir(context.root, { withFileTypes: true });
  const files = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
  for (const name of names) {
    if (!files.has(name)) {
      print(style.yellow(`  Skipped ${name}. Expected a regular file in the project root.`));
      continue;
    }
    try {
      await copyEnvFile(context.root, to, name);
    } catch {
      print(style.yellow(`  Could not copy ${name}. Check file permissions and existing files in the worktree.`));
    }
  }
}

async function start(context: ProjectContext, rawName: string | undefined): Promise<number> {
  requireMainWorktree(context);
  if (!isPast(context.state.stage, "architecture")) {
    throw new FalseworkError("Slices hold code, so they start in the foundation phase.");
  }
  if (!git(context.root, ["rev-parse", "--verify", "HEAD"]).ok) {
    throw new FalseworkError("Commit at least once before starting a slice.");
  }
  const name = requireName(rawName);
  const branch = `${SLICE_PREFIX}${name}`;
  const path = slicePath(context.root, name);
  if (git(context.root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).ok || exists(path)) {
    throw new FalseworkError(`Slice ${name} already exists. Use another name or finish it first.`);
  }
  if (hasUncommittedChanges(context.root)) {
    print(style.yellow("Uncommitted changes in the main worktree stay here; the slice starts from the last commit."));
  }
  gitOrThrow(context.root, ["worktree", "add", "-b", branch, path]);
  await writeText(join(path, specFile(name)), renderSpec(name, new Date().toISOString().slice(0, 10)));

  heading(`Slice ${name} ready`);
  print(`  Worktree: ${style.cyan(path)}`);
  print(`  Branch:   ${branch}`);
  await copyLocalEnvironment(context, path);
  heading("Next");
  const install = context.manifest.commands.install;
  print(
    `  1. Open your agent in the worktree folder above${meaningful(install) ? ` and run \`${install}\` there` : ""}.`,
  );
  print(`  2. Ask it to fill ${specFile(name)} first, then build the slice.`);
  print(`  3. When it is done: ${style.cyan(`${CLI} slice finish ${name}`)} from this folder.`);
  return 0;
}

function sliceWorktrees(root: string): Worktree[] {
  return listWorktrees(root).filter((worktree) => worktree.branch.startsWith(SLICE_PREFIX));
}

function list(context: ProjectContext): number {
  const base = requireMainWorktree(context);
  const slices = sliceWorktrees(context.root);
  if (slices.length === 0) {
    print(`No open slices. Start one with ${style.cyan(`${CLI} slice start <name>`)}.`);
    return 0;
  }
  heading("Open slices");
  for (const slice of slices) {
    const ahead = git(context.root, ["rev-list", "--count", `${base}..${slice.branch}`]).stdout || "0";
    const dirty = hasUncommittedChanges(slice.path) ? style.yellow(" · uncommitted changes") : "";
    print(`  ${style.bold(slice.branch.slice(SLICE_PREFIX.length))}  ${ahead} commit(s)${dirty}`);
    print(`    ${style.dim(slice.path)}`);
  }
  return 0;
}

async function verifySlice(slice: Worktree, name: string, base: string, runCommands: boolean): Promise<CheckResult[]> {
  const context = await loadContext(slice.path);
  const ahead = Number(git(slice.path, ["rev-list", "--count", `${base}..HEAD`]).stdout || "0");
  return [
    result(
      "clean",
      "Everything in the slice is committed",
      hasUncommittedChanges(slice.path) ? ["Commit or discard the remaining changes"] : [],
    ),
    result("commits", "The slice has commits to merge", ahead > 0 ? [] : [`No commits ahead of ${base}`]),
    await documentComplete(slice.path, specFile(name)),
    ...(await runInvariants(context)).filter((entry) => entry.status !== "pass"),
    commandsPass(context, { runCommands }),
  ];
}

function mergeSlice(context: ProjectContext, slice: Worktree): void {
  if (hasUncommittedChanges(context.root)) {
    throw new FalseworkError("Commit or stash the changes in the main worktree before merging.");
  }
  const merge = git(context.root, ["merge", "--no-ff", "--no-edit", slice.branch]);
  if (!merge.ok) {
    git(context.root, ["merge", "--abort"]);
    throw new FalseworkError(`Merge failed, nothing was changed:\n${merge.stdout || merge.stderr}`);
  }
  gitOrThrow(context.root, ["worktree", "remove", "--force", slice.path]);
  gitOrThrow(context.root, ["branch", "-d", slice.branch]);
}

async function finish(context: ProjectContext, options: SliceOptions): Promise<number> {
  const base = requireMainWorktree(context);
  const name = requireName(options.name);
  const slice = sliceWorktrees(context.root).find((worktree) => worktree.branch === `${SLICE_PREFIX}${name}`);
  if (slice === undefined) {
    throw new FalseworkError(`No open slice named ${name}. See \`${CLI} slice list\`.`);
  }
  if (options.runCommands) {
    print(style.dim("Running the project's commands inside the slice..."));
  }
  const results = await verifySlice(slice, name, base, options.runCommands);
  heading(`Slice ${name}`);
  printResults(results);
  if (hasFailures(results)) {
    print();
    print(style.red("Not ready. The agent in the slice worktree should fix the items above."));
    return 1;
  }
  heading("Changes");
  print(git(context.root, ["log", "--oneline", `${base}..${slice.branch}`]).stdout.replace(/^/gm, "  "));
  print(git(context.root, ["diff", "--stat", `${base}...${slice.branch}`]).stdout.replace(/^/gm, "  "));
  if (!options.merge) {
    print();
    print(
      `  Review the summary in ${specFile(name)}, then merge: ${style.cyan(`${CLI} slice finish ${name} --merge`)}`,
    );
    return 0;
  }
  if (options.confirm !== undefined && !(await options.confirm(`Merge slice ${name} into ${base}?`))) {
    print(`Slice ${name} was not merged. The human did not confirm.`);
    return 1;
  }
  mergeSlice(context, slice);
  print();
  print(`${style.green("✓")} Slice ${name} merged into ${base}. Worktree and branch removed.`);
  return 0;
}

export async function slice(options: SliceOptions): Promise<number> {
  const context = await loadContext(options.directory);
  switch (options.action) {
    case "start":
      return start(context, options.name);
    case "list":
      return list(context);
    case "finish":
      return finish(context, options);
    default:
      throw new FalseworkError(`Use: ${CLI} slice start <name> | slice list | slice finish <name> [--merge]`);
  }
}
