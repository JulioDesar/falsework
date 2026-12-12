import { rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTextIfExists, writeText } from "./fs.js";
import type { HookFailureMode } from "./manifest.js";
import type { AgentTarget } from "./state.js";
import { escapeRegExp, PACKAGE_NAME, PACKAGE_SPEC } from "./version.js";

export const CLAUDE_SETTINGS = ".claude/settings.json";

const FALSEWORK_COMMAND = new RegExp(`(${escapeRegExp(PACKAGE_NAME)}(@\\S+)?|falsework\\S*/cli\\.js")\\s+hook\\s`);
export const CLI_ENTRY = fileURLToPath(new URL("../cli.js", import.meta.url)).replace(/\\/g, "/");

interface HookHandler {
  type: "command";
  command: string;
  timeout?: number;
}

interface MatcherGroup {
  matcher?: string;
  hooks: HookHandler[];
}

type HookMap = Record<string, MatcherGroup[]>;

export function isPublishedInstall(entry = CLI_ENTRY): boolean {
  return entry.includes("/node_modules/");
}

export function hookCommand(event: string, entry = CLI_ENTRY): string {
  return isPublishedInstall(entry) ? `npx --yes ${PACKAGE_SPEC} hook ${event}` : `node "${entry}" hook ${event}`;
}

export function canBlock(event: string): boolean {
  return event === "pre-tool-use" || event === "stop";
}

export function hookArguments(event: string, mode: HookFailureMode): string {
  return mode === "closed" && canBlock(event) ? `${event} --fail-closed` : event;
}

const EVENTS = {
  SessionStart: "session-start",
  PreToolUse: "pre-tool-use",
  UserPromptSubmit: "user-prompt-submit",
  Stop: "stop",
};

export function falseworkHooks(mode: HookFailureMode = "open"): HookMap {
  const handler = (event: string, timeout = 60): HookHandler => ({
    type: "command",
    command: hookCommand(hookArguments(event, mode)),
    timeout,
  });
  return {
    SessionStart: [{ hooks: [handler(EVENTS.SessionStart)] }],
    PreToolUse: [
      {
        matcher: "Bash|Write|Edit|MultiEdit|NotebookEdit",
        hooks: [handler(EVENTS.PreToolUse)],
      },
    ],
    UserPromptSubmit: [{ hooks: [handler(EVENTS.UserPromptSubmit)] }],
    Stop: [{ hooks: [handler(EVENTS.Stop, 120)] }],
  };
}

export function usesAgentHooks(targets: AgentTarget[]): boolean {
  return targets.includes("claude") || targets.includes("cursor");
}

function isFalseworkGroup(group: MatcherGroup): boolean {
  return group.hooks.some((handler) => FALSEWORK_COMMAND.test(handler.command));
}

function withoutFalsework(hooks: HookMap): HookMap {
  const cleaned: HookMap = {};
  for (const [event, groups] of Object.entries(hooks)) {
    const kept = groups.filter((group) => !isFalseworkGroup(group));
    if (kept.length > 0) {
      cleaned[event] = kept;
    }
  }
  return cleaned;
}

function parseSettings(text: string | null): Record<string, unknown> {
  if (text === null || text.trim() === "") {
    return {};
  }
  return JSON.parse(text) as Record<string, unknown>;
}

function currentHooks(settings: Record<string, unknown>): HookMap {
  const hooks = settings.hooks;
  return typeof hooks === "object" && hooks !== null ? (hooks as HookMap) : {};
}

export function mergeSettings(text: string | null, mode: HookFailureMode = "open"): string {
  const settings = parseSettings(text);
  const hooks = withoutFalsework(currentHooks(settings));
  for (const [event, groups] of Object.entries(falseworkHooks(mode))) {
    hooks[event] = [...(hooks[event] ?? []), ...groups];
  }
  return `${JSON.stringify({ ...settings, hooks }, null, 2)}\n`;
}

export function removeFromSettings(text: string | null): string | null {
  const settings = parseSettings(text);
  const hooks = withoutFalsework(currentHooks(settings));
  const rest = Object.fromEntries(Object.entries(settings).filter(([key]) => key !== "hooks"));
  const result = Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest;
  return Object.keys(result).length === 0 ? null : `${JSON.stringify(result, null, 2)}\n`;
}

export async function writeAgentHooks(root: string, mode: HookFailureMode): Promise<boolean> {
  const path = join(root, CLAUDE_SETTINGS);
  const current = await readTextIfExists(path);
  const next = mergeSettings(current, mode);
  if (current === next) {
    return false;
  }
  await writeText(path, next);
  return true;
}

export async function removeAgentHooks(root: string): Promise<boolean> {
  const path = join(root, CLAUDE_SETTINGS);
  const current = await readTextIfExists(path);
  if (current === null) {
    return false;
  }
  const settings = parseSettings(current);
  if (!Object.values(currentHooks(settings)).some((groups) => groups.some(isFalseworkGroup))) {
    return false;
  }
  const next = removeFromSettings(current);
  if (next === null) {
    await rm(path);
  } else {
    await writeText(path, next);
  }
  return true;
}

export async function agentHooksInstalled(root: string, mode: HookFailureMode): Promise<boolean> {
  const current = await readTextIfExists(join(root, CLAUDE_SETTINGS));
  if (current === null) {
    return false;
  }
  const hooks = currentHooks(parseSettings(current));
  return Object.entries(EVENTS).every(([event, name]) => {
    const suffix = ` hook ${hookArguments(name, mode)}`;
    return (hooks[event] ?? []).some((group) =>
      group.hooks.some(({ command }) => FALSEWORK_COMMAND.test(command) && command.endsWith(suffix)),
    );
  });
}
