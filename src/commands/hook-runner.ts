import { recordActivity } from "../core/activity.js";
import { canBlock } from "../core/agent-hooks.js";
import { blockedReason, firstProjectRoot, unfinishedReason, type ToolAction } from "../core/agent-session.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import type { HookFailureMode } from "../core/manifest.js";

export interface HookOutcome {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type HookInput = Record<string, unknown>;

interface Invocation {
  agent: "claude" | "antigravity";
  event: string;
  mode: HookFailureMode;
}

export function isRecord(value: unknown): value is HookInput {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function output(value?: object): HookOutcome {
  return { exitCode: 0, stdout: value === undefined ? "" : JSON.stringify(value), stderr: "" };
}

function allow({ agent, event }: Invocation): HookOutcome {
  if (agent === "claude") {
    return output();
  }
  return output(event === "pre-tool-use" ? { decision: "allow" } : {});
}

function block({ agent, event }: Invocation, reason: string): HookOutcome {
  const message = `Falsework: ${reason}`;
  return agent === "claude"
    ? { exitCode: 2, stdout: "", stderr: message }
    : output({ decision: event === "stop" ? "continue" : "deny", reason: message });
}

function failure(hook: Invocation, problem: string): HookOutcome {
  const closed = hook.mode === "closed" && canBlock(hook.event);
  const reason = `${hook.event} failed (fail-${closed ? "closed" : "open"}). ${problem}`;
  return closed ? block(hook, reason) : { ...allow(hook), stderr: `Falsework: ${reason}` };
}

interface Handlers {
  toolAction: (input: HookInput) => ToolAction | null;
  notify: (context: ProjectContext, input: HookInput, event: string) => Promise<HookOutcome>;
}

async function dispatch(
  hook: Invocation,
  context: ProjectContext,
  input: HookInput,
  handlers: Handlers,
): Promise<HookOutcome> {
  if (hook.event === "pre-tool-use") {
    const action = handlers.toolAction(input);
    if (action === null) {
      return failure(hook, "Invalid tool input. Check the agent hook configuration.");
    }
    const reason = blockedReason(context, action);
    return reason === null ? allow(hook) : block(hook, reason);
  }
  if (hook.event === "stop") {
    const reason = await unfinishedReason(context);
    return reason === null ? allow(hook) : block(hook, reason);
  }
  return handlers.notify(context, input, hook.event);
}

function projectRoot(agent: Invocation["agent"], input: HookInput, startDirectory: string): string | null {
  const workspaces = agent === "antigravity" && Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
  const cwd = typeof input.cwd === "string" && input.cwd.trim() !== "" ? input.cwd : startDirectory;
  return firstProjectRoot([...workspaces, cwd]);
}

export async function runHook(
  hook: Invocation,
  input: HookInput | null,
  startDirectory: string,
  handlers: Handlers,
): Promise<HookOutcome> {
  if (input === null) {
    return failure(hook, "Expected a JSON object on stdin.");
  }
  const { agent, event } = hook;
  const active = agent === "claude" ? input.stop_hook_active : input.continuationActive;
  if (event === "stop" && active === true) {
    return allow(hook);
  }
  try {
    const root = projectRoot(agent, input, startDirectory);
    if (root === null) {
      return allow(hook);
    }
    await recordActivity(root, `${agent} ${event}`);
    const context = await loadContext(root);
    return await dispatch(hook, context, input, handlers);
  } catch {
    return failure(hook, "Ask the human to run `falsework check` in the project and retry.");
  }
}
