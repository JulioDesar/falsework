import { sessionBriefing, type ToolAction } from "../core/agent-session.js";
import { handleHumanReply, labelled } from "../core/chat-steps.js";
import type { ProjectContext } from "../core/context.js";
import type { HookFailureMode } from "../core/manifest.js";
import { isRecord, output, runHook, type HookInput, type HookOutcome } from "./hook-runner.js";

const COMMAND_ARGS = ["CommandLine", "commandLine", "command", "Command"];
const PATH_ARGS = ["Path", "path", "TargetFile", "AbsolutePath", "FilePath", "file_path"];

function systemMessage(message: string): HookOutcome {
  return output({ injectSteps: [{ systemMessage: { systemMessage: message } }] });
}

function firstString(record: HookInput, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value;
    }
  }
  return null;
}

function toolAction(input: HookInput): ToolAction | null {
  const call = input.toolCall;
  if (!isRecord(call) || !isRecord(call.args)) {
    return null;
  }
  const command = firstString(call.args, COMMAND_ARGS);
  const path = firstString(call.args, PATH_ARGS);
  if ((call.name === "run_command" && command === null) || (call.name === "write_file" && path === null)) {
    return null;
  }
  return { command, path };
}

async function notify(context: ProjectContext, input: HookInput, event: string): Promise<HookOutcome> {
  switch (event) {
    case "session-start":
      return systemMessage(await sessionBriefing(context));
    case "pre-invocation": {
      const message = typeof input.lastUserInput === "string" ? input.lastUserInput : "";
      const instruction = await handleHumanReply(context, message, "invocation");
      return instruction === null ? output({}) : systemMessage(labelled(instruction));
    }
    default:
      return output({});
  }
}

export function handleAntigravityHook(
  event: string,
  input: HookInput | null,
  mode: HookFailureMode = "open",
  directory = ".",
): Promise<HookOutcome> {
  return runHook({ agent: "antigravity", event, mode }, input, directory, { toolAction, notify });
}
