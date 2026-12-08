import { join } from "node:path";
import { AGENT_FILES } from "../core/agent-files.js";
import { loadContext } from "../core/context.js";
import { readTextIfExists, writeText } from "../core/fs.js";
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

export async function sync(directory: string, agents: string | undefined): Promise<void> {
  const context = await loadContext(directory);
  if (agents !== undefined) {
    context.state.agentTargets = parseAgents(agents);
    await saveState(context.root, context.state);
  }
  const written = await writeAgentFiles(context.root, context.state.agentTargets);
  if (written.length === 0) {
    print("Agent files already point to AGENTS.md.");
    return;
  }
  for (const file of written) {
    print(`  ${style.green("+")} ${file}`);
  }
}
