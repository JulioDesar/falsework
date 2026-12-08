import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  ".venv",
  "venv",
  "__pycache__",
  "target",
  "vendor",
]);

export function exists(path: string): boolean {
  return existsSync(path);
}

export async function readText(path: string): Promise<string> {
  return readFile(path, "utf8");
}

export async function readTextIfExists(path: string): Promise<string | null> {
  return exists(path) ? readText(path) : null;
}

export async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}

export async function listFiles(root: string, directory = root): Promise<string[]> {
  if (!exists(directory)) {
    return [];
  }
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return IGNORED_DIRECTORIES.has(entry.name) ? [] : listFiles(root, path);
      }
      return entry.isFile() ? [toPosix(relative(root, path))] : [];
    }),
  );
  return nested.flat().sort();
}

export function toPosix(path: string): string {
  return path.split(sep).join("/");
}
