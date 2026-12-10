import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { CLI } from "./context.js";
import { exists, readTextIfExists, writeText } from "./fs.js";
import { FALSEWORK_DIR } from "./state.js";
import { renderTemplateFile, targetPath, templateFiles } from "./templates.js";
import { PACKAGE_NAME, VERSION } from "./version.js";

const BLOCK = /<!-- falsework:begin -->[\s\S]*?<!-- falsework:end -->/;
const MANAGED_DIRECTORIES = ["dot-falsework/phases"];

async function writeIfChanged(path: string, content: string): Promise<boolean> {
  if ((await readTextIfExists(path)) === content) {
    return false;
  }
  await writeText(path, content);
  return true;
}

async function refreshAgentsBlock(root: string): Promise<boolean> {
  const path = join(root, "AGENTS.md");
  const current = await readTextIfExists(path);
  const block = BLOCK.exec(
    await renderTemplateFile("core", "AGENTS.md", { cli: CLI, version: VERSION, package: PACKAGE_NAME }),
  )?.[0];
  if (current === null || block === undefined || !BLOCK.test(current)) {
    return false;
  }
  return writeIfChanged(path, current.replace(BLOCK, block));
}

const LEGACY_FILES = [".falsework/gates/README.md", ".falsework/gates/.pending.json"];
const LEGACY_DIRECTORY = ".falsework/gates";

async function removeLegacyFiles(root: string): Promise<string[]> {
  const removed: string[] = [];
  for (const file of LEGACY_FILES) {
    if (exists(join(root, file))) {
      await rm(join(root, file));
      removed.push(`${file} (removed)`);
    }
  }
  const directory = join(root, LEGACY_DIRECTORY);
  if (exists(directory) && (await readdir(directory)).length === 0) {
    await rm(directory, { recursive: true });
  }
  return removed;
}

export async function refreshManagedFiles(root: string): Promise<string[]> {
  if (!exists(join(root, FALSEWORK_DIR))) {
    return [];
  }
  const written = await removeLegacyFiles(root);
  if (await refreshAgentsBlock(root)) {
    written.push("AGENTS.md (Falsework section)");
  }
  for (const directory of MANAGED_DIRECTORIES) {
    for (const file of await templateFiles("core", directory)) {
      const content = await renderTemplateFile("core", `${directory}/${file}`, {
        cli: CLI,
        version: VERSION,
        package: PACKAGE_NAME,
      });
      const target = targetPath(`${directory}/${file}`);
      if (await writeIfChanged(join(root, target), content)) {
        written.push(target);
      }
    }
  }
  return written;
}
