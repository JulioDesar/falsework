import { join } from "node:path";
import { parse, parseDocument } from "yaml";
import { FalseworkError } from "./errors.js";
import { exists, readText, writeText } from "./fs.js";

export const MANIFEST_FILE = "project.yaml";
export const UNDECIDED = "TBD";
export const NOT_APPLICABLE = "n/a";

export interface LayerRule {
  from: string;
  to: string;
}

export interface Manifest {
  name: string;
  description: string;
  stack: Record<string, string>;
  paths: { source: string[]; tests: string[] };
  commands: Record<string, string>;
  architecture: { style: string; layers: string[]; forbidden: LayerRule[] };
  conventions: { language: string; maxCommentDensity: number; maxFileLines: number };
}

export interface ManifestResult {
  manifest: Manifest;
  issues: string[];
}

type RawRecord = Record<string, unknown>;

export function isUndecided(value: string): boolean {
  return value.trim().toUpperCase() === UNDECIDED || value.trim() === "";
}

export function isNotApplicable(value: string): boolean {
  return value.trim().toLowerCase() === NOT_APPLICABLE;
}

export function meaningful(value: string | undefined): value is string {
  return value !== undefined && !isUndecided(value) && !isNotApplicable(value);
}

function asRecord(value: unknown): RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as RawRecord) : {};
}

function asStringRecord(value: unknown, field: string, issues: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(asRecord(value))) {
    if (typeof entry === "string" || typeof entry === "number") {
      result[key] = String(entry);
    } else {
      issues.push(`${field}.${key} must be a string (use "${UNDECIDED}" or "${NOT_APPLICABLE}" when needed)`);
    }
  }
  return result;
}

function asStringList(value: unknown, fallback: string[]): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }
  return fallback;
}

function asLayerRules(value: unknown, issues: string[]): LayerRule[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry, index) => {
    const rule = asRecord(entry);
    if (typeof rule.from === "string" && typeof rule.to === "string") {
      return [{ from: rule.from, to: rule.to }];
    }
    issues.push(`architecture.forbidden[${index}] needs "from" and "to"`);
    return [];
  });
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function normalizeManifest(raw: unknown): ManifestResult {
  const issues: string[] = [];
  const root = asRecord(raw);
  const paths = asRecord(root.paths);
  const architecture = asRecord(root.architecture);
  const conventions = asRecord(root.conventions);
  const comments = asRecord(conventions.comments);

  if (typeof root.name !== "string" || root.name.trim() === "") {
    issues.push("name is required");
  }

  const manifest: Manifest = {
    name: typeof root.name === "string" ? root.name : "",
    description: typeof root.description === "string" ? root.description : "",
    stack: asStringRecord(root.stack, "stack", issues),
    paths: {
      source: asStringList(paths.source, ["src"]),
      tests: asStringList(paths.tests, ["tests"]),
    },
    commands: asStringRecord(root.commands, "commands", issues),
    architecture: {
      style: typeof architecture.style === "string" ? architecture.style : UNDECIDED,
      layers: asStringList(architecture.layers, []),
      forbidden: asLayerRules(architecture.forbidden, issues),
    },
    conventions: {
      language: typeof conventions.language === "string" ? conventions.language : "en",
      maxCommentDensity: asNumber(comments.maxDensity, 0.1),
      maxFileLines: asNumber(conventions.maxFileLines, 300),
    },
  };

  return { manifest, issues };
}

export async function loadManifest(root: string): Promise<ManifestResult> {
  const path = join(root, MANIFEST_FILE);
  if (!exists(path)) {
    throw new FalseworkError(`${MANIFEST_FILE} not found in ${root}`);
  }
  try {
    return normalizeManifest(parse(await readText(path)));
  } catch (error) {
    if (error instanceof FalseworkError) {
      throw error;
    }
    throw new FalseworkError(`${MANIFEST_FILE} is not valid YAML: ${(error as Error).message}`);
  }
}

export function undecidedFields(record: Record<string, string>, prefix: string): string[] {
  return Object.entries(record)
    .filter(([, value]) => isUndecided(value))
    .map(([key]) => `${prefix}.${key}`);
}

export async function fillUndecidedCommands(root: string, commands: Record<string, string>): Promise<string[]> {
  const path = join(root, MANIFEST_FILE);
  const document = parseDocument(await readText(path));
  const filled: string[] = [];
  for (const [key, command] of Object.entries(commands)) {
    const current = document.getIn(["commands", key]);
    if (current === undefined || (typeof current === "string" && isUndecided(current))) {
      document.setIn(["commands", key], command);
      filled.push(key);
    }
  }
  if (filled.length > 0) {
    await writeText(path, document.toString());
  }
  return filled;
}
