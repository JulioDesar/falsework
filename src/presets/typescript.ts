import { basename, join } from "node:path";
import { createAdr } from "../core/adr.js";
import type { ProjectContext } from "../core/context.js";
import { readTextIfExists, writeText } from "../core/fs.js";
import { fillUndecidedCommands } from "../core/manifest.js";
import { copyTemplate } from "../core/templates.js";
import { packageManager, renderCiWorkflow } from "./package-manager.js";

export const TYPESCRIPT_DEV_DEPENDENCIES: Record<string, string> = {
  "@eslint/js": "^10.0.1",
  "@types/node": "^24.0.0",
  cspell: "^10.7.0",
  "dependency-cruiser": "^18.9.1",
  eslint: "^10.16.0",
  "eslint-plugin-sonarjs": "^4.2.3",
  prettier: "^3.10.2",
  typescript: "~6.0.3",
  "typescript-eslint": "^8.75.0",
  vitest: "^5.1.2",
};

export interface PresetReport {
  created: string[];
  skipped: string[];
  notes: string[];
}

function scripts(source: string, tests: string): Record<string, string> {
  return {
    build: "tsc -p tsconfig.build.json",
    typecheck: "tsc --noEmit",
    lint: "eslint . && depcruise " + source,
    format: "prettier --write .",
    "format:check": "prettier --check .",
    test: "vitest run",
    spell: `cspell --no-progress "${source}/**" "${tests}/**"`,
    prepare: "git config core.hooksPath .githooks || exit 0",
  };
}

function packageName(name: string, root: string): string {
  const slug = (name || basename(root))
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "app";
}

async function mergePackageJson(context: ProjectContext, source: string, tests: string): Promise<string> {
  const path = join(context.root, "package.json");
  const current = await readTextIfExists(path);
  const manifest = (current === null ? {} : JSON.parse(current)) as Record<string, unknown>;
  const existingScripts = (manifest.scripts ?? {}) as Record<string, string>;
  const existingDevDependencies = (manifest.devDependencies ?? {}) as Record<string, string>;
  const merged = {
    name: packageName(context.manifest.name, context.root),
    version: "0.1.0",
    private: true,
    type: "module",
    engines: { node: ">=22.12" },
    ...manifest,
    scripts: { ...scripts(source, tests), ...existingScripts },
    devDependencies: { ...TYPESCRIPT_DEV_DEPENDENCIES, ...existingDevDependencies },
  };
  await writeText(path, `${JSON.stringify(merged, null, 2)}\n`);
  return current === null ? "package.json" : "package.json (merged)";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function renderDependencyCruiser(context: ProjectContext, source: string): string {
  const base = escapeRegExp(source);
  const layerRules = context.manifest.architecture.forbidden.map((rule) => ({
    name: `${rule.from}-must-not-import-${rule.to}`,
    severity: "error",
    from: { path: `^${base}/${escapeRegExp(rule.from)}` },
    to: { path: `^${base}/${escapeRegExp(rule.to)}` },
  }));
  const config = {
    forbidden: [{ name: "no-circular", severity: "error", from: {}, to: { circular: true } }, ...layerRules],
    options: {
      doNotFollow: { path: "node_modules" },
      tsConfig: { fileName: "tsconfig.json" },
      tsPreCompilationDeps: true,
    },
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

async function writeIfMissing(root: string, file: string, content: string, report: PresetReport): Promise<void> {
  if ((await readTextIfExists(join(root, file))) !== null) {
    report.skipped.push(file);
    return;
  }
  await writeText(join(root, file), content);
  report.created.push(file);
}

export async function applyTypescriptPreset(context: ProjectContext, now: Date): Promise<PresetReport> {
  const source = context.manifest.paths.source[0] ?? "src";
  const tests = context.manifest.paths.tests[0] ?? "tests";
  const manager = packageManager(context.manifest.stack.packageManager);
  const copied = await copyTemplate("presets/typescript", context.root, {
    source,
    tests,
    maxFileLines: context.manifest.conventions.maxFileLines,
  });
  const report: PresetReport = { created: copied.created, skipped: copied.skipped, notes: [] };

  report.created.push(await mergePackageJson(context, source, tests));
  await writeIfMissing(context.root, ".dependency-cruiser.json", renderDependencyCruiser(context, source), report);
  await writeIfMissing(context.root, ".github/workflows/ci.yml", renderCiWorkflow(manager), report);

  const adr = await createAdr(
    context.root,
    {
      title: "TypeScript toolchain",
      status: "proposed",
      dependencies: [...Object.keys(TYPESCRIPT_DEV_DEPENDENCIES), "@types/*"],
      context:
        "The project needs formatting, linting, type checking, tests, architecture boundary checks and spell checking that run the same way locally and in CI.",
      decision:
        "Use TypeScript in strict mode, ESLint with typescript-eslint and SonarJS (no commented-out code, ASCII identifiers, size and complexity limits), Prettier, Vitest, dependency-cruiser for layer rules and cspell for English spelling.",
      consequences:
        "Every check runs from package.json scripts and in CI. Adding a tool or relaxing a rule requires a new ADR.",
    },
    now,
  );
  report.created.push(adr);

  const filled = await fillUndecidedCommands(context.root, {
    install: manager.install,
    build: manager.run("build"),
    lint: manager.run("lint"),
    typecheck: manager.run("typecheck"),
    test: manager.run("test"),
    format: manager.run("format"),
  });
  if (filled.length > 0) {
    report.notes.push(`project.yaml commands filled: ${filled.join(", ")}`);
  }
  report.notes.push(`Review ${adr} with the human and set status: accepted.`);
  report.notes.push(`Run \`${manager.install}\`, then lint, typecheck and test.`);
  return report;
}
