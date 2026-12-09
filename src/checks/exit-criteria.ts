import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { loadAdrs } from "../core/adr.js";
import type { ProjectContext } from "../core/context.js";
import { exists, listFiles, readTextIfExists } from "../core/fs.js";
import { isGitRepository, listWorktrees } from "../core/git.js";
import { meaningful, undecidedFields } from "../core/manifest.js";
import type { PhaseId } from "../core/phases.js";
import { FALSEWORK_DIR } from "../core/state.js";
import { result, skipped, type CheckResult } from "./result.js";

const FILL_MARKER = /<!--\s*fill:/;
const CHECKLIST_ITEM = /^\s*[-*]\s+\[( |x|X|~)\]\s*(.*)$/;
const VERIFIED_COMMANDS = ["lint", "typecheck", "test", "build"];
const FALSEWORK_WORKFLOWS = new Set(["falsework.yml", "secrets.yml"]);
const OTHER_CI_FILES = [
  ".gitlab-ci.yml",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  ".circleci/config.yml",
  "Jenkinsfile",
];

export interface CriteriaOptions {
  runCommands: boolean;
}

export async function documentComplete(root: string, file: string): Promise<CheckResult> {
  const text = await readTextIfExists(join(root, file));
  const title = `${file} is complete`;
  if (text === null) {
    return result(`doc:${file}`, title, [`${file} does not exist`], "pending");
  }
  const open = text
    .split(/\r?\n/)
    .flatMap((line, index) => (FILL_MARKER.test(line) ? [`${file}:${index + 1} still has a fill marker`] : []));
  return result(`doc:${file}`, title, open, "pending");
}

export function checklistProblems(text: string, name: string): string[] {
  return text.split(/\r?\n/).flatMap((line, index) => {
    const item = CHECKLIST_ITEM.exec(line);
    if (item === null) {
      return [];
    }
    const [, mark, label = ""] = item;
    if (mark === " ") {
      return [`${name}:${index + 1} ${label}`];
    }
    if (mark === "~" && !/n\/a:\s*\S/i.test(label)) {
      return [`${name}:${index + 1} marked n/a without a reason`];
    }
    return [];
  });
}

async function checklistComplete(root: string, name: string): Promise<CheckResult> {
  const file = join(FALSEWORK_DIR, "checklists", `${name}.md`);
  const text = await readTextIfExists(join(root, file));
  const title = `${name} checklist is complete`;
  if (text === null) {
    return result(`checklist:${name}`, title, [`${file} does not exist`], "pending");
  }
  return result(`checklist:${name}`, title, checklistProblems(text, name), "pending");
}

function gateAnswered(context: ProjectContext, phase: PhaseId): CheckResult {
  const answered = context.state.gates[phase] !== undefined;
  return result(
    `gate:${phase}`,
    `The human answered the ${phase} gate`,
    answered ? [] : ["The human answers it with the `gate` tool or `falsework gate`"],
    "pending",
  );
}

function manifestDecided(context: ProjectContext, section: "stack" | "commands"): CheckResult {
  const fields = undecidedFields(context.manifest[section], section);
  if (
    section === "stack" &&
    undecidedFields({ style: context.manifest.architecture.style }, "architecture").length > 0
  ) {
    fields.push("architecture.style");
  }
  return result(
    `decided:${section}`,
    `project.yaml ${section} has no TBD`,
    fields.map((field) => `${field} is TBD`),
    "pending",
  );
}

async function acceptedAdr(root: string): Promise<CheckResult> {
  const accepted = (await loadAdrs(root)).filter((adr) => adr.status === "accepted");
  return result(
    "adr",
    "At least one accepted ADR",
    accepted.length > 0 ? [] : ["No ADR with status: accepted"],
    "pending",
  );
}

async function ciConfigured(root: string): Promise<CheckResult> {
  const workflows = (await listFiles(root, join(root, ".github", "workflows"))).filter(
    (file) => !FALSEWORK_WORKFLOWS.has(file.split("/").pop() ?? ""),
  );
  const found = workflows.length > 0 || OTHER_CI_FILES.some((file) => exists(join(root, file)));
  return result(
    "ci",
    "A CI pipeline runs lint, typecheck and tests",
    found ? [] : ["No CI configuration besides Falsework's"],
    "pending",
  );
}

function fileExists(root: string, file: string): CheckResult {
  return result(`file:${file}`, `${file} exists`, exists(join(root, file)) ? [] : [`${file} is missing`], "pending");
}

export function commandsPass(context: ProjectContext, options: CriteriaOptions): CheckResult {
  const title = "lint, typecheck, test and build commands pass";
  if (!options.runCommands) {
    return skipped("commands", title, "Runs during `advance`.");
  }
  const problems: string[] = [];
  for (const name of VERIFIED_COMMANDS) {
    const command = context.manifest.commands[name];
    if (!meaningful(command)) {
      continue;
    }
    const run = spawnSync(command, {
      cwd: context.root,
      shell: true,
      encoding: "utf8",
      stdio: "pipe",
      timeout: 600_000,
    });
    if (run.status !== 0) {
      const output = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim().split(/\r?\n/).slice(-8);
      problems.push(`${name} (${command}) failed:`, ...output.map((line) => `    ${line}`));
    }
  }
  return result("commands", title, problems, "pending");
}

function noOpenSlices(root: string): CheckResult {
  const open = isGitRepository(root)
    ? listWorktrees(root).filter((worktree) => worktree.branch.startsWith("slice/"))
    : [];
  return result(
    "slices",
    "No slice is left open",
    open.map((worktree) => `${worktree.branch} at ${worktree.path}: finish or remove it`),
    "pending",
  );
}

export async function exitCriteria(
  context: ProjectContext,
  phase: PhaseId,
  options: CriteriaOptions,
): Promise<CheckResult[]> {
  const { root } = context;
  const criteria: Record<PhaseId, () => Promise<CheckResult[]>> = {
    discovery: async () => [await documentComplete(root, "docs/product.md")],
    architecture: async () => [
      await documentComplete(root, "docs/architecture.md"),
      await documentComplete(root, "docs/glossary.md"),
      manifestDecided(context, "stack"),
      await acceptedAdr(root),
    ],
    foundation: async () => [
      manifestDecided(context, "commands"),
      await ciConfigured(root),
      fileExists(root, ".env.example"),
      commandsPass(context, options),
    ],
    hardening: async () => [
      await checklistComplete(root, "security"),
      ...(context.state.profile === "regulated" ? [await checklistComplete(root, "compliance")] : []),
    ],
    delivery: async () => [
      await checklistComplete(root, "delivery"),
      noOpenSlices(root),
      commandsPass(context, options),
    ],
    release: async () => [
      await documentComplete(root, "docs/runbook.md"),
      await checklistComplete(root, "release"),
      noOpenSlices(root),
      commandsPass(context, options),
    ],
  };
  return [...(await criteria[phase]()), gateAnswered(context, phase)];
}
