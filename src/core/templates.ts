import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FalseworkError } from "./errors.js";
import { exists, listFiles, readText, writeText } from "./fs.js";

export const TEMPLATES_ROOT = fileURLToPath(new URL("../../templates/", import.meta.url));

export type TemplateVariables = Record<string, string | number>;

export interface CopyReport {
  created: string[];
  skipped: string[];
}

export function render(content: string, variables: TemplateVariables): string {
  return content.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, key: string) =>
    key in variables ? String(variables[key]) : placeholder,
  );
}

export function targetPath(templatePath: string): string {
  return templatePath
    .split("/")
    .map((segment) => (segment.startsWith("dot-") ? `.${segment.slice(4)}` : segment))
    .join("/");
}

export async function availableTemplates(group: string): Promise<string[]> {
  const directory = join(TEMPLATES_ROOT, group);
  if (!exists(directory)) {
    return [];
  }
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

export async function copyTemplate(
  template: string,
  destination: string,
  variables: TemplateVariables,
  overwrite = false,
): Promise<CopyReport> {
  const source = join(TEMPLATES_ROOT, template);
  if (!exists(source)) {
    throw new FalseworkError(`Unknown template: ${template}`);
  }
  const report: CopyReport = { created: [], skipped: [] };
  for (const file of await listFiles(source)) {
    const target = targetPath(file);
    const output = join(destination, target);
    if (exists(output) && !overwrite) {
      report.skipped.push(target);
      continue;
    }
    await writeText(output, render(await readText(join(source, file)), variables));
    report.created.push(target);
  }
  return report;
}

export async function renderTemplateFile(
  template: string,
  templatePath: string,
  variables: TemplateVariables,
): Promise<string> {
  return render(await readText(join(TEMPLATES_ROOT, template, templatePath)), variables);
}

export async function templateFiles(template: string, directory: string): Promise<string[]> {
  const root = join(TEMPLATES_ROOT, template);
  return listFiles(join(root, directory));
}
