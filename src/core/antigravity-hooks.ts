import { rm } from "node:fs/promises";
import { join } from "node:path";
import { hookArguments, hookCommand } from "./agent-hooks.js";
import { readTextIfExists, writeText } from "./fs.js";
import type { HookFailureMode } from "./manifest.js";

export const ANTIGRAVITY_HOOKS = ".agents/hooks.json";

const HOOK_NAME = "falsework";
const EVENTS: [string, string, number][] = [
  ["SessionStart", "session-start", 60],
  ["PreToolUse", "pre-tool-use", 60],
  ["PreInvocation", "pre-invocation", 60],
  ["Stop", "stop", 120],
];

type Json = Record<string, unknown>;

export function antigravityHooks(mode: HookFailureMode = "open"): Json {
  return Object.fromEntries(
    EVENTS.map(([event, name, timeout]) => {
      const command = hookCommand(`antigravity ${hookArguments(name, mode)}`);
      const handler = { type: "command", command, timeout };
      return [event, event === "PreToolUse" ? [{ matcher: "*", hooks: [handler] }] : [handler]];
    }),
  );
}

function parse(text: string | null): Json {
  return text === null || text.trim() === "" ? {} : (JSON.parse(text) as Json);
}

function serialize(config: Json): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function withFalseworkHooks(text: string | null, mode: HookFailureMode = "open"): string {
  return serialize({ ...parse(text), [HOOK_NAME]: antigravityHooks(mode) });
}

export async function writeAntigravityHooks(root: string, mode: HookFailureMode): Promise<boolean> {
  const path = join(root, ANTIGRAVITY_HOOKS);
  const current = await readTextIfExists(path);
  const next = withFalseworkHooks(current, mode);
  if (current === next) {
    return false;
  }
  await writeText(path, next);
  return true;
}

export async function removeAntigravityHooks(root: string): Promise<boolean> {
  const path = join(root, ANTIGRAVITY_HOOKS);
  const config = parse(await readTextIfExists(path));
  if (config[HOOK_NAME] === undefined) {
    return false;
  }
  const rest = Object.fromEntries(Object.entries(config).filter(([name]) => name !== HOOK_NAME));
  if (Object.keys(rest).length === 0) {
    await rm(path);
  } else {
    await writeText(path, serialize(rest));
  }
  return true;
}

export async function antigravityHooksInstalled(root: string, mode: HookFailureMode): Promise<boolean> {
  const installed = parse(await readTextIfExists(join(root, ANTIGRAVITY_HOOKS)))[HOOK_NAME];
  return JSON.stringify(installed) === JSON.stringify(antigravityHooks(mode));
}
