import { rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTextIfExists, writeText } from "./fs.js";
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

export function falseworkHooks(): HookMap {
  return {
    SessionStart: [{ hooks: [{ type: "command", command: hookCommand("session-start"), timeout: 60 }] }],
    PreToolUse: [
      {
        matcher: "Bash|Write|Edit|MultiEdit|NotebookEdit",
        hooks: [{ type: "command", command: hookCommand("pre-tool-use"), timeout: 60 }],
      },
    ],
    UserPromptSubmit: [{ hooks: [{ type: "command", command: hookCommand("user-prompt-submit"), timeout: 60 }] }],
    Stop: [{ hooks: [{ type: "command", command: hookCommand("stop"), timeout: 120 }] }],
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

export function mergeSettings(text: string | null): string {
  const settings = parseSettings(text);
  const hooks = withoutFalsework(currentHooks(settings));
  for (const [event, groups] of Object.entries(falseworkHooks())) {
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

export async function writeAgentHooks(root: string): Promise<boolean> {
  const path = join(root, CLAUDE_SETTINGS);
  const current = await readTextIfExists(path);
  const next = mergeSettings(current);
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

export async function agentHooksInstalled(root: string): Promise<boolean> {
  const current = await readTextIfExists(join(root, CLAUDE_SETTINGS));
  if (current === null) {
    return false;
  }
  const hooks = currentHooks(parseSettings(current));
  return ["SessionStart", "PreToolUse", "UserPromptSubmit", "Stop"].every((event) =>
    (hooks[event] ?? []).some((group) => isFalseworkGroup(group)),
  );
}
