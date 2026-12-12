import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { approvedDependencyPatterns, loadAdrs, matchesPattern } from "../core/adr.js";
import type { ProjectContext } from "../core/context.js";
import { readDeclaredDependencies } from "../core/dependencies.js";
import { listFiles, readTextIfExists } from "../core/fs.js";
import { undecidedFields } from "../core/manifest.js";
import { isPast } from "../core/phases.js";
import { AGENT_FILES } from "../core/agent-files.js";
import { CLAUDE_SETTINGS, agentHooksInstalled, usesAgentHooks } from "../core/agent-hooks.js";
import { ANTIGRAVITY_HOOKS, antigravityHooksInstalled } from "../core/antigravity-hooks.js";
import { COMMIT_HOOK, commitHookUpToDate } from "../core/commit-hook.js";
import { missingMcpConfigs } from "../core/mcp-config.js";
import { checkCodeRules } from "./code-rules.js";
import { result, skipped, type CheckResult } from "./result.js";

const PLACEHOLDER_FILES = new Set([".gitkeep", ".keep"]);

function checkManifest(context: ProjectContext): CheckResult {
  const { manifest, state } = context;
  const problems = [...context.manifestIssues];
  if (isPast(state.stage, "architecture")) {
    problems.push(...undecidedFields(manifest.stack, "stack").map((field) => `${field} is still TBD`));
    if (undecidedFields({ style: manifest.architecture.style }, "architecture").length > 0) {
      problems.push("architecture.style is still TBD");
    }
  }
  if (isPast(state.stage, "foundation")) {
    problems.push(...undecidedFields(manifest.commands, "commands").map((field) => `${field} is still TBD`));
  }
  return result("manifest", "project.yaml is valid and decided for this phase", problems);
}

async function checkNoEarlySource(context: ProjectContext): Promise<CheckResult> {
  const title = "No source code before the foundation phase";
  if (context.state.adopted) {
    return skipped("early-source", title, "Adopted project: existing code is documented, not blocked.");
  }
  if (isPast(context.state.stage, "architecture")) {
    return result("early-source", title, []);
  }
  const directories = [...context.manifest.paths.source, ...context.manifest.paths.tests];
  const files = (
    await Promise.all(directories.map((directory) => listFiles(context.root, join(context.root, directory))))
  )
    .flat()
    .filter((file) => !PLACEHOLDER_FILES.has(file.split("/").pop() ?? ""));
  return result(
    "early-source",
    title,
    files.map((file) => `${file} exists during ${context.state.stage}`),
  );
}

async function checkDependencies(context: ProjectContext): Promise<CheckResult> {
  const title = "Every dependency is approved by an accepted ADR";
  if (!isPast(context.state.stage, "architecture")) {
    return result("dependencies", title, []);
  }
  const declared = await readDeclaredDependencies(context.root);
  if (declared.length === 0) {
    return skipped(
      "dependencies",
      title,
      "No supported dependency manifest found (package.json, requirements.txt, go.mod).",
    );
  }
  const patterns = approvedDependencyPatterns(await loadAdrs(context.root));
  const problems = declared.flatMap(({ source, names }) =>
    names
      .filter((name) => !patterns.some((pattern) => matchesPattern(name, pattern)))
      .map((name) => `${source}: "${name}" is not listed in any accepted ADR`),
  );
  return result("dependencies", title, problems);
}

function isTrackedByGit(root: string, file: string): boolean {
  try {
    return execFileSync("git", ["ls-files", "--", file], { cwd: root, encoding: "utf8", stdio: "pipe" }).trim() !== "";
  } catch {
    return false;
  }
}

async function checkEnvironmentSafety(context: ProjectContext): Promise<CheckResult> {
  const problems: string[] = [];
  const gitignore = await readTextIfExists(join(context.root, ".gitignore"));
  const ignoresEnv = gitignore
    ?.split(/\r?\n/)
    .some((line) => /^\/?(\.env|\.env\*|\.env\.\*|\*\.env)$/.test(line.trim()));
  if (ignoresEnv !== true) {
    problems.push(".gitignore does not ignore .env");
  }
  if (isTrackedByGit(context.root, ".env")) {
    problems.push(".env is committed to git; remove it and rotate every secret it contained");
  }
  return result("env", "Secrets stay out of the repository", problems);
}

async function pointerProblems(context: ProjectContext): Promise<string[]> {
  const problems: string[] = [];
  for (const target of context.state.agentTargets) {
    const file = AGENT_FILES[target]?.path;
    if (file === undefined) {
      continue;
    }
    const text = await readTextIfExists(join(context.root, file));
    if (text?.includes("AGENTS.md") !== true) {
      problems.push(`${file} is missing or does not point to AGENTS.md; run \`falsework sync\``);
    }
  }
  return problems;
}

async function checkAgentFiles(context: ProjectContext): Promise<CheckResult> {
  const problems = await pointerProblems(context);
  if ((await readTextIfExists(join(context.root, "AGENTS.md"))) === null) {
    problems.push("AGENTS.md is missing");
  }
  for (const file of await missingMcpConfigs(context.root, context.state.agentTargets)) {
    problems.push(`${file} does not register the Falsework MCP server; run \`falsework sync\``);
  }
  const mode = context.manifest.hooks.failureMode;
  if (context.state.agentTargets.includes("antigravity") && !(await antigravityHooksInstalled(context.root, mode))) {
    problems.push(`${ANTIGRAVITY_HOOKS} hooks are missing or out of date. Run \`falsework sync\``);
  }
  if (usesAgentHooks(context.state.agentTargets) && !(await agentHooksInstalled(context.root, mode))) {
    problems.push(`${CLAUDE_SETTINGS} hooks are missing or out of date. Run \`falsework sync\``);
  }
  return result("agent-files", "Agent instructions, hooks and MCP server are in place", problems);
}

async function checkCommitHook(context: ProjectContext): Promise<CheckResult> {
  const upToDate = await commitHookUpToDate(context.root, context.manifest);
  return result(
    "commit-hook",
    "Commit message rules match project.yaml",
    upToDate ? [] : [`${COMMIT_HOOK} is missing or out of date; run \`falsework sync\``],
  );
}

export async function runInvariants(context: ProjectContext): Promise<CheckResult[]> {
  return [
    checkManifest(context),
    await checkNoEarlySource(context),
    await checkDependencies(context),
    await checkEnvironmentSafety(context),
    await checkAgentFiles(context),
    await checkCommitHook(context),
    ...(await checkCodeRules(context)),
  ];
}
