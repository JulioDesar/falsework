import { sessionBriefing, type ToolAction } from "../core/agent-session.js";
import { handleHumanReply, labelled } from "../core/chat-steps.js";
import type { ProjectContext } from "../core/context.js";
import type { HookFailureMode } from "../core/manifest.js";
import { handleAntigravityHook } from "./antigravity-hook.js";
import { isRecord, output, runHook, type HookInput, type HookOutcome } from "./hook-runner.js";

export { findProjectRoot } from "../core/agent-session.js";
export type { HookInput, HookOutcome } from "./hook-runner.js";

function addContext(event: string, text: string): HookOutcome {
  return output({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function toolAction(input: HookInput): ToolAction | null {
  const args = input.tool_input;
  if (!isRecord(args)) {
    return null;
  }
  const command = text(args.command);
  const path = text(args.file_path) ?? text(args.notebook_path) ?? text(args.path);
  return command === null && path === null ? null : { command, path };
}

async function notify(context: ProjectContext, input: HookInput, event: string): Promise<HookOutcome> {
  switch (event) {
    case "session-start":
      return addContext("SessionStart", await sessionBriefing(context));
    case "user-prompt-submit": {
      const prompt = text(input.prompt);
      const message = prompt === null ? null : await handleHumanReply(context, prompt, "submission");
      return message === null ? output() : addContext("UserPromptSubmit", labelled(message));
    }
    default:
      return { exitCode: 1, stdout: "", stderr: `Unknown hook event: ${event}` };
  }
}

export function handleHook(
  event: string,
  input: HookInput | null,
  startDirectory: string,
  mode: HookFailureMode = "open",
): Promise<HookOutcome> {
  return runHook({ agent: "claude", event, mode }, input, startDirectory, { toolAction, notify });
}

async function readStdin(): Promise<HookInput | null> {
  if (process.stdin.isTTY) {
    return null;
  }
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk as Buffer);
    }
    const input: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return isRecord(input) ? input : null;
  } catch {
    return null;
  }
}

export async function hook(
  event: string | undefined,
  directory: string,
  subevent?: string,
  mode: HookFailureMode = "open",
): Promise<number> {
  const input = await readStdin();
  const outcome =
    event === "antigravity"
      ? await handleAntigravityHook(subevent ?? "", input, mode, directory)
      : await handleHook(event ?? "", input, process.env.CLAUDE_PROJECT_DIR ?? directory, mode);
  if (outcome.stdout !== "") {
    process.stdout.write(`${outcome.stdout}\n`);
  }
  if (outcome.stderr !== "") {
    process.stderr.write(`${outcome.stderr}\n`);
  }
  return outcome.exitCode;
}
