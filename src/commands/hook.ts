import { dirname, join, resolve } from "node:path";
import { exitCriteria } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import { exists } from "../core/fs.js";
import { currentBranch } from "../core/git.js";
import { guardCommand, guardPath } from "../core/guard.js";
import { PHASE_DEFINITIONS } from "../core/phases.js";
import { STATE_FILE } from "../core/state.js";

export interface HookOutcome {
  exitCode: number;
  stdout: string;
  stderr: string;
}

type HookInput = Record<string, unknown>;

const ALLOW: HookOutcome = { exitCode: 0, stdout: "", stderr: "" };
const SLICE_PREFIX = "slice/";

export function findProjectRoot(start: string): string | null {
  let directory = resolve(start);
  for (;;) {
    if (exists(join(directory, STATE_FILE))) {
      return directory;
    }
    const parent = dirname(directory);
    if (parent === directory) {
      return null;
    }
    directory = parent;
  }
}

function block(reason: string): HookOutcome {
  return { exitCode: 2, stdout: "", stderr: `Falsework: ${reason}` };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function bullet(lines: string[]): string[] {
  return lines.map((line) => `- ${line}`);
}

async function sessionStart(context: ProjectContext): Promise<HookOutcome> {
  const { state, manifest } = context;
  const lines = [`Falsework: ${manifest.name} (${state.profile} profile). Project rules are in AGENTS.md.`];
  if (state.stage === "complete") {
    lines.push("Every phase is complete. Keep following AGENTS.md; the human may eject Falsework.");
  } else {
    const phase = PHASE_DEFINITIONS[state.stage];
    lines.push(`Current phase: ${phase.title}. ${phase.goal}`, `Read .falsework/phases/${phase.id}.md before working.`);
    const open = (await exitCriteria(context, state.stage, { runCommands: false })).filter(
      (entry) => entry.status === "pending",
    );
    if (open.length > 0) {
      lines.push("Open exit criteria:", ...bullet(open.map((entry) => entry.title)));
    }
  }
  const branch = currentBranch(context.root);
  if (branch.startsWith(SLICE_PREFIX)) {
    const slice = branch.slice(SLICE_PREFIX.length);
    lines.push(
      `You are in the worktree of slice "${slice}" (branch ${branch}). Work only on this slice.`,
      `Its spec is docs/slices/${slice}.md: fill it first and get the human's OK before writing code.`,
    );
  }
  const violations = (await runInvariants(context)).filter((entry) => entry.status === "fail");
  if (violations.length > 0) {
    lines.push("Rule violations to fix first:", ...bullet(violations.flatMap((entry) => entry.details)));
  }
  lines.push("Read docs/worklog.md for where the last session stopped.");
  const output = { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: lines.join("\n") } };
  return { exitCode: 0, stdout: JSON.stringify(output), stderr: "" };
}

function preToolUse(context: ProjectContext, input: HookInput): HookOutcome {
  const toolInput = (input.tool_input ?? {}) as HookInput;
  const command = text(toolInput.command);
  if (command !== null) {
    const reason = guardCommand(command);
    if (reason !== null) {
      return block(reason);
    }
  }
  const path = text(toolInput.file_path) ?? text(toolInput.notebook_path) ?? text(toolInput.path);
  if (path !== null) {
    const reason = guardPath(context, path);
    if (reason !== null) {
      return block(reason);
    }
  }
  return ALLOW;
}

async function stop(context: ProjectContext, input: HookInput): Promise<HookOutcome> {
  if (input.stop_hook_active === true) {
    return ALLOW;
  }
  const violations = (await runInvariants(context)).filter((entry) => entry.status === "fail");
  if (violations.length === 0) {
    return ALLOW;
  }
  const details = violations.flatMap((entry) => [entry.title, ...entry.details.map((detail) => `  ${detail}`)]);
  return block(
    [
      "the project breaks its rules, so the task is not done yet:",
      ...details,
      "Fix these, or tell the human plainly why you cannot. Do not report the task as done.",
    ].join("\n"),
  );
}

export async function handleHook(event: string, input: HookInput, startDirectory: string): Promise<HookOutcome> {
  const root = findProjectRoot(text(input.cwd) ?? startDirectory);
  if (root === null) {
    return ALLOW;
  }
  try {
    const context = await loadContext(root);
    switch (event) {
      case "session-start":
        return await sessionStart(context);
      case "pre-tool-use":
        return preToolUse(context, input);
      case "stop":
        return await stop(context, input);
      default:
        return { exitCode: 1, stdout: "", stderr: `Unknown hook event: ${event}` };
    }
  } catch {
    return ALLOW;
  }
}

async function readStdin(): Promise<HookInput> {
  if (process.stdin.isTTY) {
    return {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  try {
    return raw === "" ? {} : (JSON.parse(raw) as HookInput);
  } catch {
    return {};
  }
}

export async function hook(event: string | undefined, directory: string): Promise<number> {
  const startDirectory = process.env.CLAUDE_PROJECT_DIR ?? directory;
  const outcome = await handleHook(event ?? "", await readStdin(), startDirectory);
  if (outcome.stdout !== "") {
    process.stdout.write(`${outcome.stdout}\n`);
  }
  if (outcome.stderr !== "") {
    process.stderr.write(`${outcome.stderr}\n`);
  }
  return outcome.exitCode;
}
