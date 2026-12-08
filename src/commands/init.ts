import { basename, join, resolve } from "node:path";
import { CLI } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { listFiles } from "../core/fs.js";
import { isProfile, PROFILES, type Profile } from "../core/phases.js";
import { choose, type Prompter } from "../core/prompt.js";
import {
  AGENT_TARGETS,
  createState,
  isFalseworkProject,
  parseAgents,
  saveState,
  type AgentTarget,
} from "../core/state.js";
import { COMMIT_HOOK, writeCommitHook } from "../core/commit-hook.js";
import { loadManifest } from "../core/manifest.js";
import { copyTemplate } from "../core/templates.js";
import { heading, print, style } from "../core/ui.js";
import { VERSION } from "../core/version.js";
import { writeAgentFiles } from "./sync.js";

export interface InitOptions {
  directory: string;
  name?: string | undefined;
  description?: string | undefined;
  profile?: string | undefined;
  agents?: string | undefined;
  yes: boolean;
}

interface InitAnswers {
  name: string;
  description: string;
  profile: Profile;
  agents: AgentTarget[];
}

function parseProfile(value: string): Profile {
  if (!isProfile(value)) {
    throw new FalseworkError(`Unknown profile: ${value}. Use: ${PROFILES.join(", ")}`);
  }
  return value;
}

async function collectAnswers(options: InitOptions, root: string, prompter: Prompter): Promise<InitAnswers> {
  const defaults = {
    name: options.name ?? basename(root),
    description: options.description ?? "",
    profile: parseProfile(options.profile ?? "production"),
    agents: parseAgents(options.agents ?? AGENT_TARGETS.join(",")),
  };
  if (options.yes || !prompter.interactive) {
    return defaults;
  }
  print(style.dim("Press Enter to accept the value in parentheses."));
  const name = await prompter.ask("Project name:", defaults.name);
  const description = await prompter.ask("One-line description:", defaults.description || "TBD");
  print(style.dim("  prototype: short path, no hardening or release phases"));
  print(style.dim("  production: every phase"));
  print(style.dim("  regulated: every phase plus a compliance checklist (LGPD, GDPR, HIPAA, PCI)"));
  const profile = await choose(prompter, "Profile:", PROFILES, defaults.profile);
  const agents = parseAgents(
    await prompter.ask(`AI tools in use (${AGENT_TARGETS.join(",")}):`, defaults.agents.join(",")),
  );
  return { name, description, profile, agents };
}

export async function init(options: InitOptions, prompter: Prompter, now = new Date()): Promise<void> {
  const root = resolve(options.directory);
  if (isFalseworkProject(root)) {
    throw new FalseworkError("This project already uses Falsework. Run `falsework status`.");
  }
  const answers = await collectAnswers(options, root, prompter);
  const existingSource = [
    ...(await listFiles(root, join(root, "src"))),
    ...(await listFiles(root, join(root, "tests"))),
  ];
  const adopted = existingSource.length > 0;

  const report = await copyTemplate("core", root, {
    name: answers.name,
    nameYaml: JSON.stringify(answers.name),
    descriptionYaml: JSON.stringify(answers.description || "TBD"),
    date: now.toISOString().slice(0, 10),
    cli: CLI,
    version: VERSION,
  });
  const state = createState(answers.profile, answers.agents, adopted, now);
  await saveState(root, state);
  const agentFiles = await writeAgentFiles(root, answers.agents);
  const hook = await writeCommitHook(root, (await loadManifest(root)).manifest);
  if (hook.written) {
    agentFiles.push(COMMIT_HOOK);
  }

  heading(`Falsework initialized: ${answers.name} (${answers.profile})`);
  for (const file of [...report.created, ...agentFiles]) {
    print(`  ${style.green("+")} ${file}`);
  }
  for (const file of report.skipped) {
    print(`  ${style.dim(`= ${file} (kept existing)`)}`);
  }
  if (adopted) {
    print();
    print(
      style.yellow("Existing code found: this project is adopted. Phases document what exists instead of blocking it."),
    );
  }
  if (!hook.activated) {
    print();
    print(style.yellow("Not a git repository yet: run `git init`, then `falsework sync` to activate the commit hook."));
  }
  heading("Next");
  print(`  1. Commit these files.`);
  print(
    `  2. Open your AI agent in this folder and say: ${style.cyan('"Read AGENTS.md and start the current phase."')}`,
  );
  print(`  3. Check progress any time with ${style.cyan(`${CLI} status`)}.`);
}
