import { blockedReason, firstProjectRoot, sessionBriefing, unfinishedReason } from "../core/agent-session.js";
import { recordActivity } from "../core/activity.js";
import { handleHumanReply, labelled } from "../core/chat-steps.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import type { HookInput, HookOutcome } from "./hook.js";

const COMMAND_ARGS = ["CommandLine", "commandLine", "command", "Command"];
const PATH_ARGS = ["Path", "path", "TargetFile", "AbsolutePath", "FilePath", "file_path"];

function output(value: object): HookOutcome {
  return { exitCode: 0, stdout: JSON.stringify(value), stderr: "" };
}

function systemMessage(message: string): HookOutcome {
  return output({ injectSteps: [{ systemMessage: { systemMessage: message } }] });
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value;
    }
  }
  return null;
}

function preToolUse(context: ProjectContext, input: HookInput): HookOutcome {
  const toolCall = (input.toolCall ?? {}) as Record<string, unknown>;
  const args = (toolCall.args ?? {}) as Record<string, unknown>;
  const reason = blockedReason(context, {
    command: firstString(args, COMMAND_ARGS),
    path: firstString(args, PATH_ARGS),
  });
  return reason === null ? output({ decision: "allow" }) : output({ decision: "deny", reason: `Falsework: ${reason}` });
}

async function preInvocation(context: ProjectContext, input: HookInput): Promise<HookOutcome> {
  const message = typeof input.lastUserInput === "string" ? input.lastUserInput : "";
  const instruction = await handleHumanReply(context, message, "invocation");
  return instruction === null ? output({}) : systemMessage(labelled(instruction));
}

async function stop(context: ProjectContext, input: HookInput): Promise<HookOutcome> {
  if (input.continuationActive === true) {
    return output({});
  }
  const reason = await unfinishedReason(context);
  return reason === null ? output({}) : output({ decision: "continue", reason: `Falsework: ${reason}` });
}

function fallback(event: string): HookOutcome {
  return output(event === "pre-tool-use" ? { decision: "allow" } : {});
}

export async function handleAntigravityHook(event: string, input: HookInput): Promise<HookOutcome> {
  const workspaces = Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
  const root = firstProjectRoot([...workspaces, input.cwd]);
  if (root === null) {
    return fallback(event);
  }
  await recordActivity(root, `antigravity ${event}`);
  try {
    const context = await loadContext(root);
    switch (event) {
      case "session-start":
        return systemMessage(await sessionBriefing(context));
      case "pre-tool-use":
        return preToolUse(context, input);
      case "pre-invocation":
        return await preInvocation(context, input);
      case "stop":
        return await stop(context, input);
      default:
        return fallback(event);
    }
  } catch {
    return fallback(event);
  }
}
