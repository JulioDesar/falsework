import { blockedReason, findProjectRoot, sessionBriefing, unfinishedReason } from "../core/agent-session.js";
import { recordActivity } from "../core/activity.js";
import { handleHumanReply, labelled } from "../core/chat-steps.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import { handleAntigravityHook } from "./antigravity-hook.js";

export { findProjectRoot } from "../core/agent-session.js";

export interface HookOutcome {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type HookInput = Record<string, unknown>;

const ALLOW: HookOutcome = { exitCode: 0, stdout: "", stderr: "" };

function block(reason: string): HookOutcome {
  return { exitCode: 2, stdout: "", stderr: `Falsework: ${reason}` };
}

function addContext(event: string, text: string): HookOutcome {
  return {
    exitCode: 0,
    stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }),
    stderr: "",
  };
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function preToolUse(context: ProjectContext, input: HookInput): HookOutcome {
  const toolInput = (input.tool_input ?? {}) as HookInput;
  const reason = blockedReason(context, {
    command: text(toolInput.command),
    path: text(toolInput.file_path) ?? text(toolInput.notebook_path) ?? text(toolInput.path),
  });
  return reason === null ? ALLOW : block(reason);
}

async function userPromptSubmit(context: ProjectContext, input: HookInput): Promise<HookOutcome> {
  const prompt = text(input.prompt);
  const message = prompt === null ? null : await handleHumanReply(context, prompt, "submission");
  return message === null ? ALLOW : addContext("UserPromptSubmit", labelled(message));
}

async function stop(context: ProjectContext, input: HookInput): Promise<HookOutcome> {
  if (input.stop_hook_active === true) {
    return ALLOW;
  }
  const reason = await unfinishedReason(context);
  return reason === null ? ALLOW : block(reason);
}

export async function handleHook(event: string, input: HookInput, startDirectory: string): Promise<HookOutcome> {
  const root = findProjectRoot(text(input.cwd) ?? startDirectory);
  if (root === null) {
    return ALLOW;
  }
  await recordActivity(root, `claude ${event}`);
  try {
    const context = await loadContext(root);
    switch (event) {
      case "session-start":
        return addContext("SessionStart", await sessionBriefing(context));
      case "pre-tool-use":
        return preToolUse(context, input);
      case "user-prompt-submit":
        return await userPromptSubmit(context, input);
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

export async function hook(event: string | undefined, directory: string, subevent?: string): Promise<number> {
  const input = await readStdin();
  const outcome =
    event === "antigravity"
      ? await handleAntigravityHook(subevent ?? "", input)
      : await handleHook(event ?? "", input, process.env.CLAUDE_PROJECT_DIR ?? directory);
  if (outcome.stdout !== "") {
    process.stdout.write(`${outcome.stdout}\n`);
  }
  if (outcome.stderr !== "") {
    process.stderr.write(`${outcome.stderr}\n`);
  }
  return outcome.exitCode;
}
