import { join } from "node:path";
import { readTextIfExists, writeText } from "./fs.js";

export const LOCAL_ONLY_FILES = [".falsework/gates/.pending.json", ".falsework/.activity.json"];

export async function ensureIgnored(root: string, entries = LOCAL_ONLY_FILES): Promise<string[]> {
  const path = join(root, ".gitignore");
  const current = (await readTextIfExists(path)) ?? "";
  const lines = new Set(current.split(/\r?\n/).map((line) => line.trim()));
  const missing = entries.filter((entry) => !lines.has(entry));
  if (missing.length > 0) {
    const separator = current === "" || current.endsWith("\n") ? "" : "\n";
    await writeText(path, `${current}${separator}${missing.join("\n")}\n`);
  }
  return missing;
}
