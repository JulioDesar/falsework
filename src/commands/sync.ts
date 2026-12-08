import { join } from "node:path";
import { AGENT_FILES } from "../core/agent-files.js";
import { CLAUDE_SETTINGS, usesAgentHooks, writeAgentHooks } from "../core/agent-hooks.js";
import { COMMIT_HOOK, writeCommitHook } from "../core/commit-hook.js";
import { loadContext } from "../core/context.js";
import { readTextIfExists, writeText } from "../core/fs.js";
import type { Manifest } from "../core/manifest.js";
import { parseAgents, saveState, type AgentTarget } from "../core/state.js";
import { print, style } from "../core/ui.js";

export async function writeAgentFiles(root: string, targets: AgentTarget[]): Promise<string[]> {
  const written: string[] = [];
  for (const target of targets) {
    const { path, content } = AGENT_FILES[target];
    const current = await readTextIfExists(join(root, path));
    if (current?.includes("AGENTS.md") === true) {
      continue;
    }
    const merged = current === null ? content : `${content}\n${current}`;
    await writeText(join(root, path), merged);
    written.push(path);
  }
  return written;
}

export interface GeneratedReport {
  written: string[];
  hookActive: boolean;
}

export async function writeGeneratedFiles(
  root: string,
  manifest: Manifest,
  targets: AgentTarget[],
): Promise<GeneratedReport> {
  const written = await writeAgentFiles(root, targets);
  const commitHook = await writeCommitHook(root, manifest);
  if (commitHook.written) {
    written.push(COMMIT_HOOK);
  }
  if (usesAgentHooks(targets) && (await writeAgentHooks(root))) {
    written.push(CLAUDE_SETTINGS);
  }
  return { written, hookActive: commitHook.activated };
}

export async function sync(directory: string, agents: string | undefined): Promise<void> {
  const context = await loadContext(directory);
  if (agents !== undefined) {
    context.state.agentTargets = parseAgents(agents);
    await saveState(context.root, context.state);
  }
  const report = await writeGeneratedFiles(context.root, context.manifest, context.state.agentTargets);
  for (const file of report.written) {
    print(`  ${style.green("+")} ${file}`);
  }
  if (report.written.length === 0) {
    print("Agent files, agent hooks and the commit hook are up to date.");
  }
  if (!report.hookActive) {
    print(style.yellow("  Commit hook not active: run `git init` and then `git config core.hooksPath .githooks`."));
  }
}
