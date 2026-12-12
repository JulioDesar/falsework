import { dirname, join, resolve } from "node:path";
import { exitCriteria } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import type { ProjectContext } from "./context.js";
import { exists } from "./fs.js";
import { currentBranch } from "./git.js";
import { guardCommand, guardPath } from "./guard.js";
import { PHASE_DEFINITIONS } from "./phases.js";
import { FALSEWORK_DIR, STATE_FILE } from "./state.js";

const SLICE_PREFIX = "slice/";

export function findProjectRoot(start: string, marker = STATE_FILE): string | null {
  let directory = resolve(start);
  for (;;) {
    if (exists(join(directory, marker))) {
      return directory;
    }
    const parent = dirname(directory);
    if (parent === directory) {
      return null;
    }
    directory = parent;
  }
}

export function firstProjectRoot(candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim() !== "") {
      const root = findProjectRoot(candidate, FALSEWORK_DIR);
      if (root !== null) {
        return root;
      }
    }
  }
  return null;
}

function bullet(lines: string[]): string[] {
  return lines.map((line) => `- ${line}`);
}

async function phaseLines(context: ProjectContext): Promise<string[]> {
  const { state } = context;
  if (state.stage === "complete") {
    return ["Every phase is complete. Keep following AGENTS.md; the human may eject Falsework."];
  }
  const phase = PHASE_DEFINITIONS[state.stage];
  const lines = [
    `Current phase: ${phase.title}. ${phase.goal}`,
    `Read .falsework/phases/${phase.id}.md before working.`,
  ];
  const open = (await exitCriteria(context, state.stage, { runCommands: false })).filter(
    (entry) => entry.status === "pending",
  );
  if (open.length > 0) {
    lines.push("Open exit criteria:", ...bullet(open.map((entry) => entry.title)));
  }
  return lines;
}

function sliceLines(context: ProjectContext): string[] {
  const branch = currentBranch(context.root);
  if (!branch.startsWith(SLICE_PREFIX)) {
    return [];
  }
  const slice = branch.slice(SLICE_PREFIX.length);
  return [
    `You are in the worktree of slice "${slice}" (branch ${branch}). Work only on this slice.`,
    `Its spec is docs/slices/${slice}.md: fill it first and get the human's OK before writing code.`,
  ];
}

export async function sessionBriefing(context: ProjectContext): Promise<string> {
  const { state, manifest } = context;
  const violations = (await runInvariants(context)).filter((entry) => entry.status === "fail");
  return [
    `Falsework: ${manifest.name} (${state.profile} profile). Project rules are in AGENTS.md.`,
    `Use the falsework MCP tools with project="${context.root}": status, check, adr, slice_start, slice_list, slice_finish.`,
    "The tools advance, slice_merge and eject ask the human to confirm, in a form or in the chat. Call them when the human asks for that step or agrees to it. Relay the confirmation question word for word.",
    ...(await phaseLines(context)),
    ...sliceLines(context),
    ...(violations.length > 0
      ? ["Rule violations to fix first:", ...bullet(violations.flatMap((entry) => entry.details))]
      : []),
    "Read docs/worklog.md for where the last session stopped.",
  ].join("\n");
}

export interface ToolAction {
  command: string | null;
  path: string | null;
}

export function blockedReason(context: ProjectContext, action: ToolAction): string | null {
  return (
    (action.command === null ? null : guardCommand(action.command)) ??
    (action.path === null ? null : guardPath(context, action.path))
  );
}

export async function unfinishedReason(context: ProjectContext): Promise<string | null> {
  const violations = (await runInvariants(context)).filter((entry) => entry.status === "fail");
  if (violations.length === 0) {
    return null;
  }
  return [
    "the project breaks its rules, so the task is not done yet:",
    ...violations.flatMap((entry) => [entry.title, ...entry.details.map((detail) => `  ${detail}`)]),
    "Fix these, or tell the human plainly why you cannot. Do not report the task as done.",
  ].join("\n");
}
