import { rm } from "node:fs/promises";
import { join } from "node:path";
import { CLAUDE_SETTINGS, removeAgentHooks } from "../core/agent-hooks.js";
import { removeMcpConfigs } from "../core/mcp-config.js";
import { ANTIGRAVITY_HOOKS, removeAntigravityHooks } from "../core/antigravity-hooks.js";
import { CLI, loadContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { exists, readTextIfExists, writeText } from "../core/fs.js";
import { runGate } from "../core/gates.js";
import type { Prompter } from "../core/prompt.js";
import { FALSEWORK_DIR } from "../core/state.js";
import { heading, print, style } from "../core/ui.js";

const BLOCK = /\n*<!-- falsework:begin -->[\s\S]*?<!-- falsework:end -->\n*/;
const TEMPORARY_FILES = [FALSEWORK_DIR, ".github/workflows/falsework.yml"];

export function stripFalseworkBlock(text: string): string {
  return (
    text
      .replace(BLOCK, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

export interface EjectOptions {
  directory: string;
  force: boolean;
}

async function removeTemporaryFiles(root: string): Promise<string[]> {
  const removed: string[] = [];
  for (const path of TEMPORARY_FILES) {
    if (exists(join(root, path))) {
      await rm(join(root, path), { recursive: true, force: true });
      removed.push(path);
    }
  }
  const agentsPath = join(root, "AGENTS.md");
  const agents = await readTextIfExists(agentsPath);
  if (agents !== null && BLOCK.test(agents)) {
    await writeText(agentsPath, stripFalseworkBlock(agents));
    removed.push("AGENTS.md → Falsework section");
  }

  if (await removeAgentHooks(root)) {
    removed.push(`${CLAUDE_SETTINGS} → Falsework hooks`);
  }
  removed.push(...(await removeMcpConfigs(root)).map((file) => `${file} → Falsework MCP server`));
  if (await removeAntigravityHooks(root)) {
    removed.push(`${ANTIGRAVITY_HOOKS} → Falsework hooks`);
  }
  return removed;
}

export async function eject(options: EjectOptions, prompter: Prompter, now = new Date()): Promise<void> {
  const context = await loadContext(options.directory);
  if (context.state.stage !== "complete" && !options.force) {
    throw new FalseworkError(
      `The project is still in the ${context.state.stage} phase. Finish every phase, or run \`${CLI} eject --force\` to abandon the process.`,
    );
  }
  if (options.force) {
    print(style.yellow("Forced eject: skipping the remaining phases and the final gate."));
  } else if (context.state.gates.graduation === undefined) {
    print("Final gate before removing the falsework.");
    print();
    await runGate(context, "graduation", prompter, now);
  }

  const removed = await removeTemporaryFiles(context.root);

  heading("Falsework removed");
  for (const path of removed) {
    print(`  ${style.red("-")} ${path}`);
  }
  heading("What stays");
  print(
    "  AGENTS.md, project.yaml, docs/ (product, architecture, glossary, conventions, decisions, worklog, runbook),",
  );
  print("  the stack's lint, type and test tooling, and every CI workflow except falsework.yml.");
  print();
  print(style.dim('Commit the result: git commit -am "chore: eject falsework"'));
}
