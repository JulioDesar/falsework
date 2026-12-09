import { join } from "node:path";
import type { ProjectContext } from "./context.js";
import { FalseworkError } from "./errors.js";
import { exists, writeText } from "./fs.js";
import { meaningful, type Manifest } from "./manifest.js";
import type { PhaseId } from "./phases.js";
import type { Prompter } from "./prompt.js";
import { FALSEWORK_DIR, saveState } from "./state.js";
import { print, style } from "./ui.js";

export type GateId = PhaseId | "graduation";

interface Mention {
  terms: string[];
  mode: "any" | "all";
}

export interface GateQuestion {
  prompt: string;
  mention?: (manifest: Manifest) => Mention | null;
  verify?: (answer: string, context: ProjectContext) => string | null;
}

const MIN_WORDS = 8;
const MIN_LENGTH = 40;
export const MAX_ATTEMPTS = 3;
const ALIASES: Record<string, string[]> = {
  postgresql: ["postgres", "pg"],
  javascript: ["js"],
  typescript: ["ts"],
  mongodb: ["mongo"],
};

function coreTerm(value: string): string {
  return (value.split(/[@\s]/)[0] ?? value).toLowerCase();
}

function stack(manifest: Manifest, ...keys: string[]): string[] {
  return keys
    .map((key) => manifest.stack[key])
    .filter(meaningful)
    .map(coreTerm);
}

function mentionAll(terms: string[]): Mention | null {
  return terms.length === 0 ? null : { terms, mode: "all" };
}

function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function mentions(answer: string, term: string): boolean {
  const haystack = compact(answer);
  return [term, ...(ALIASES[term] ?? [])].some((candidate) => haystack.includes(compact(candidate)));
}

function verifyFilePaths(answer: string, context: ProjectContext): string | null {
  const candidates = answer.match(/[\w@.\-/]+\.[A-Za-z0-9]+/g) ?? [];
  const existing = candidates.filter((candidate) => exists(join(context.root, candidate)));
  const inside = (roots: string[]) =>
    existing.some((file) => roots.some((root) => file.startsWith(`${root.replace(/\/$/, "")}/`)));
  if (!inside(context.manifest.paths.source)) {
    return "Include the path of a source file that exists, for example src/billing/invoice.ts.";
  }
  if (!inside(context.manifest.paths.tests)) {
    return "Include the path of a test file that exists.";
  }
  return null;
}

export const GATES: Record<GateId, GateQuestion[]> = {
  discovery: [
    { prompt: "In your own words: what problem does this project solve, and for whom?" },
    { prompt: "What will the first version deliberately NOT do?" },
    { prompt: "What personal or sensitive data will the system store, if any, and why does it need it?" },
  ],
  architecture: [
    {
      prompt: "Which language and framework does the project use, and why were they chosen over the alternatives?",
      mention: (manifest) => mentionAll(stack(manifest, "language", "framework")),
    },
    {
      prompt: "Where is the data stored, and why that option?",
      mention: (manifest) => mentionAll(stack(manifest, "database")),
    },
    { prompt: "Describe how one typical request travels through the system, from the user to the data and back." },
  ],
  foundation: [
    {
      prompt: "Which command runs the tests, and what happens when a test fails in CI?",
      mention: (manifest) =>
        meaningful(manifest.commands.test) ? { terms: [manifest.commands.test], mode: "all" } : null,
    },
    { prompt: "Where do secrets such as API keys and passwords live, and why are they not in the code?" },
    { prompt: "What stops code in one layer from importing a layer it must not depend on?" },
  ],
  hardening: [
    { prompt: "How does a user prove who they are, and how does the system decide what each user may do?" },
    { prompt: "What happens to user input before it reaches the database?" },
    { prompt: "If an attacker got a copy of the database, what would they be able to read?" },
  ],
  delivery: [
    {
      prompt:
        "Pick one feature that was built. Which source file implements it and which test file covers it? Include both paths.",
      verify: verifyFilePaths,
    },
    { prompt: "Which part of the code would you be most careful about changing, and why?" },
  ],
  release: [
    { prompt: "How is a new version deployed, and how do you roll back a bad one?" },
    { prompt: "Production is down. Where do you look first, and who gets notified?" },
  ],
  graduation: [
    {
      prompt: "Without looking: which language, framework and database does this project use?",
      mention: (manifest) => mentionAll(stack(manifest, "language", "framework", "database")),
    },
    { prompt: "Name one rule the code must follow and what enforces it automatically." },
    { prompt: "What do you check before accepting a change an AI agent proposes in this project?" },
  ],
};

const TRIVIAL = /^(yes|no|ok|okay|sim|nao|si|idk|n\/a|none|nothing|test|asdf|\.+|-+)$/i;

function lengthProblem(text: string): string | null {
  const words = text.split(/\s+/).filter((word) => word !== "");
  if (
    TRIVIAL.test(text.normalize("NFKD").replace(/\p{M}/gu, "")) ||
    words.length < MIN_WORDS ||
    text.length < MIN_LENGTH
  ) {
    return `Answer in at least ${MIN_WORDS} words, in your own words. Any language is fine.`;
  }
  return null;
}

function mentionProblem(question: GateQuestion, text: string, manifest: Manifest): string | null {
  const mention = question.mention?.(manifest) ?? null;
  if (mention === null) {
    return null;
  }
  const missing = mention.terms.filter((term) => !mentions(text, term));
  const failed = mention.mode === "all" ? missing.length > 0 : missing.length === mention.terms.length;
  return failed ? "That does not match what project.yaml says. Check the project docs and answer again." : null;
}

export function validateAnswer(question: GateQuestion, answer: string, context: ProjectContext): string | null {
  const text = answer.trim();
  return (
    lengthProblem(text) ?? mentionProblem(question, text, context.manifest) ?? question.verify?.(text, context) ?? null
  );
}

async function askQuestion(question: GateQuestion, prompter: Prompter, context: ProjectContext): Promise<string> {
  let feedback: string | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const answer =
      prompter.answer === undefined
        ? await prompter.ask(`${style.cyan("?")} ${question.prompt}\n  >`)
        : await prompter.answer(question.prompt, feedback);
    feedback = validateAnswer(question, answer, context);
    if (feedback === null) {
      return answer.trim();
    }
    if (prompter.answer === undefined) {
      print(`  ${style.yellow(feedback)}`);
    }
  }
  throw new FalseworkError("Gate not passed. Review the docs with your agent and try again later.");
}

export async function saveGate(context: ProjectContext, gate: GateId, answers: string[], now: Date): Promise<string> {
  const sections = GATES[gate].map((question, index) => `## ${question.prompt}\n\n${answers[index] ?? ""}\n`);
  const file = join(FALSEWORK_DIR, "gates", `${gate}.md`);
  await writeText(
    join(context.root, file),
    `# Gate: ${gate}\n\nAnswered ${now.toISOString()}\n\n${sections.join("\n")}`,
  );
  context.state.gates[gate] = now.toISOString();
  await saveState(context.root, context.state);
  return file;
}

export async function runGate(context: ProjectContext, gate: GateId, prompter: Prompter, now: Date): Promise<string> {
  if (!prompter.interactive) {
    throw new FalseworkError(
      "Gates must be answered by a human, in a terminal or in the chat. Agents: call the `gate` MCP tool, or ask the human to run `falsework gate`.",
    );
  }
  print(style.bold(`Gate: ${gate}`));
  print(style.dim("Answer in your own words, in any language. These answers are saved in the repository."));
  print();
  const answers: string[] = [];
  for (const question of GATES[gate]) {
    answers.push(await askQuestion(question, prompter, context));
  }
  return saveGate(context, gate, answers, now);
}
