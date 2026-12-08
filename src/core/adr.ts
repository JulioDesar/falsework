import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { exists, readText, writeText } from "./fs.js";

export const DECISIONS_DIR = "docs/decisions";

const NON_DECISION_FILES = new Set(["README.md", "template.md"]);
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

export interface Adr {
  file: string;
  number: number;
  title: string;
  status: string;
  dependencies: string[];
}

function parseAdr(file: string, text: string): Adr {
  const match = FRONTMATTER.exec(text);
  const frontmatter = (match === null ? {} : (parse(match[1] ?? "") ?? {})) as Record<string, unknown>;
  const heading = /^#\s+(.+)$/m.exec(text);
  const dependencies = Array.isArray(frontmatter.dependencies)
    ? frontmatter.dependencies.filter((entry): entry is string => typeof entry === "string")
    : [];
  return {
    file,
    number: Number.parseInt(file, 10) || 0,
    title: heading?.[1]?.trim() ?? file,
    status: typeof frontmatter.status === "string" ? frontmatter.status.toLowerCase() : "proposed",
    dependencies,
  };
}

export async function loadAdrs(root: string): Promise<Adr[]> {
  const directory = join(root, DECISIONS_DIR);
  if (!exists(directory)) {
    return [];
  }
  const files = (await readdir(directory)).filter((file) => file.endsWith(".md") && !NON_DECISION_FILES.has(file));
  const adrs = await Promise.all(files.map(async (file) => parseAdr(file, await readText(join(directory, file)))));
  return adrs.sort((left, right) => left.number - right.number);
}

export function approvedDependencyPatterns(adrs: Adr[]): string[] {
  return adrs.filter((adr) => adr.status === "accepted").flatMap((adr) => adr.dependencies);
}

export function matchesPattern(name: string, pattern: string): boolean {
  return pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;
}

export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export interface NewAdr {
  title: string;
  status: "proposed" | "accepted";
  dependencies: string[];
  context?: string;
  decision?: string;
  consequences?: string;
}

function renderAdr(number: number, adr: NewAdr, date: string): string {
  const padded = String(number).padStart(4, "0");
  const dependencies =
    adr.dependencies.length === 0 ? "[]" : `\n${adr.dependencies.map((name) => `  - "${name}"`).join("\n")}`;
  return `---
status: ${adr.status}
date: ${date}
dependencies: ${dependencies}
---

# ${padded}. ${adr.title}

## Context

${adr.context ?? "<!-- fill: What problem or force makes this decision necessary? -->"}

## Options considered

${adr.decision === undefined ? "<!-- fill: Two or three options, each with pros and cons for this project. -->" : "See Decision."}

## Decision

${adr.decision ?? "<!-- fill: What was chosen, in one or two sentences. -->"}

## Consequences

${adr.consequences ?? "<!-- fill: What becomes easier, what becomes harder, what must now be true. -->"}
`;
}

export async function createAdr(root: string, adr: NewAdr, now: Date): Promise<string> {
  const existing = await loadAdrs(root);
  const number = Math.max(0, ...existing.map((entry) => entry.number)) + 1;
  const file = `${String(number).padStart(4, "0")}-${slugify(adr.title) || "decision"}.md`;
  await writeText(join(root, DECISIONS_DIR, file), renderAdr(number, adr, now.toISOString().slice(0, 10)));
  return `${DECISIONS_DIR}/${file}`;
}
