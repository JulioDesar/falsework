import { join } from "node:path";
import { readTextIfExists } from "./fs.js";

export interface DeclaredDependencies {
  source: string;
  names: string[];
}

type Reader = (text: string) => string[];

function readPackageJson(text: string): string[] {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  const sections = ["dependencies", "devDependencies", "optionalDependencies"];
  return sections.flatMap((section) => {
    const entries = manifest[section];
    return typeof entries === "object" && entries !== null ? Object.keys(entries) : [];
  });
}

function readRequirements(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split("#")[0]?.trim() ?? "")
    .filter((line) => line !== "" && !line.startsWith("-"))
    .map((line) => (/^[A-Za-z0-9_.-]+/.exec(line)?.[0] ?? "").toLowerCase())
    .filter((name) => name !== "");
}

function goRequirement(line: string, inBlock: boolean): string | null {
  const entry = inBlock ? line : /^require\s+(.+)$/.exec(line)?.[1];
  if (entry === undefined || entry === "" || entry.includes("// indirect")) {
    return null;
  }
  return entry.split(/\s+/)[0] ?? null;
}

function readGoMod(text: string): string[] {
  const names: string[] = [];
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("require (") || (inBlock && line === ")")) {
      inBlock = line.startsWith("require (");
      continue;
    }
    const name = goRequirement(line, inBlock);
    if (name !== null && name !== "") {
      names.push(name);
    }
  }
  return names;
}

const READERS: Record<string, Reader> = {
  "package.json": readPackageJson,
  "requirements.txt": readRequirements,
  "requirements-dev.txt": readRequirements,
  "go.mod": readGoMod,
};

export async function readDeclaredDependencies(root: string): Promise<DeclaredDependencies[]> {
  const found: DeclaredDependencies[] = [];
  for (const [source, reader] of Object.entries(READERS)) {
    const text = await readTextIfExists(join(root, source));
    if (text !== null) {
      found.push({ source, names: reader(text) });
    }
  }
  return found;
}
