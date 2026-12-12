import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exitCriteria } from "../src/checks/exit-criteria.js";
import { runInvariants } from "../src/checks/invariants.js";
import { advance } from "../src/commands/advance.js";
import { eject } from "../src/commands/eject.js";
import { init } from "../src/commands/init.js";
import { sync } from "../src/commands/sync.js";
import { agentHooksInstalled } from "../src/core/agent-hooks.js";
import { antigravityHooksInstalled } from "../src/core/antigravity-hooks.js";
import { applyTypescriptPreset } from "../src/presets/typescript.js";
import { loadContext } from "../src/core/context.js";
import type { Prompter } from "../src/core/prompt.js";

function scriptedPrompter(answers: string[], interactive = true): Prompter {
  return {
    interactive,
    ask: async () => answers.shift() ?? "",
    close: () => undefined,
  };
}

async function fillMarkers(root: string, file: string): Promise<void> {
  const path = join(root, file);
  const text = await readFile(path, "utf8");
  await writeFile(path, text.replace(/<!--\s*fill:[\s\S]*?-->/g, "Filled in by the team."));
}

async function failing(root: string): Promise<string[]> {
  const context = await loadContext(root);
  return (await runInvariants(context)).filter((entry) => entry.status === "fail").map((entry) => entry.id);
}

describe("project lifecycle", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("guides a project from init to eject", async () => {
    await init({ directory: root, name: "invoice-service", yes: true }, scriptedPrompter([]));
    expect(existsSync(join(root, "AGENTS.md"))).toBe(true);
    expect(existsSync(join(root, "CLAUDE.md"))).toBe(true);
    expect(await readFile(join(root, "AGENTS.md"), "utf8")).toContain("https://www.npmjs.com/package/@falsework/cli");
    expect(await readFile(join(root, ".github", "workflows", "falsework.yml"), "utf8")).toMatch(
      /npx --yes @falsework\/cli@[\d.]+ check/,
    );
    expect(existsSync(join(root, ".githooks", "commit-msg"))).toBe(true);
    for (const file of [".mcp.json", ".cursor/mcp.json", ".vscode/mcp.json", ".agents/mcp_config.json"]) {
      expect(await readFile(join(root, file), "utf8")).toContain('"falsework"');
    }
    expect(await failing(root)).toEqual([]);

    const manifestFile = join(root, "project.yaml");
    const original = await readFile(manifestFile, "utf8");
    expect(original).toContain("copyEnvFiles: []");
    expect(await readFile(join(root, ".falsework", "phases", "delivery.md"), "utf8")).toContain("slices.copyEnvFiles");
    await writeFile(manifestFile, original.replace("scopes: []", "scopes: [api]"));
    expect(await failing(root)).toContain("commit-hook");
    await writeFile(manifestFile, original);

    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "index.ts"), "export const ready = true;\n");
    expect(await failing(root)).toContain("early-source");
    await rm(join(root, "src"), { recursive: true });

    expect(await advance({ directory: root, runCommands: false })).toBe(1);
    await fillMarkers(root, "docs/product.md");
    expect(await advance({ directory: root, runCommands: false })).toBe(0);

    await fillMarkers(root, "docs/architecture.md");
    await fillMarkers(root, "docs/glossary.md");
    const manifestPath = join(root, "project.yaml");
    const manifest = (await readFile(manifestPath, "utf8"))
      .replace("language: TBD", "language: typescript")
      .replace("runtime: TBD", "runtime: node@22")
      .replace("framework: TBD", "framework: fastify@5")
      .replace("database: TBD", "database: postgresql@16")
      .replace("packageManager: TBD", "packageManager: npm")
      .replace("hosting: TBD", "hosting: fly.io")
      .replace("style: TBD", "style: modular-monolith")
      .replace("forbidden: []", "forbidden:\n    - from: domain\n      to: infrastructure");
    await writeFile(manifestPath, manifest);
    await mkdir(join(root, "docs", "decisions"), { recursive: true });
    await writeFile(
      join(root, "docs", "decisions", "0001-use-fastify.md"),
      "---\nstatus: accepted\ndependencies: [fastify]\n---\n\n# 0001. Use Fastify\n",
    );
    expect(await advance({ directory: root, runCommands: false })).toBe(0);

    const context = await loadContext(root);
    await applyTypescriptPreset(context, new Date());
    expect(await failing(root)).toContain("dependencies");
    const toolchain = join(root, "docs", "decisions", "0002-typescript-toolchain.md");
    await writeFile(toolchain, (await readFile(toolchain, "utf8")).replace("status: proposed", "status: accepted"));
    expect(await failing(root)).toEqual([]);
    expect(await readFile(join(root, ".dependency-cruiser.json"), "utf8")).toContain(
      "domain-must-not-import-infrastructure",
    );

    const foundation = await exitCriteria(await loadContext(root), "foundation", { runCommands: false });
    expect(foundation.find((entry) => entry.id === "decided:commands")?.details).toEqual(["commands.dev is TBD"]);

    await eject({ directory: root, force: true });
    expect(existsSync(join(root, ".falsework"))).toBe(false);
    expect(existsSync(join(root, ".github", "workflows", "falsework.yml"))).toBe(false);
    expect(existsSync(join(root, ".github", "workflows", "secrets.yml"))).toBe(true);
    expect(existsSync(join(root, ".github", "workflows", "commits.yml"))).toBe(true);
    expect(existsSync(join(root, ".githooks", "commit-msg"))).toBe(true);
    expect(existsSync(join(root, ".mcp.json"))).toBe(false);
    expect(existsSync(join(root, ".agents", "mcp_config.json"))).toBe(false);
    const agents = await readFile(join(root, "AGENTS.md"), "utf8");
    expect(agents).not.toContain("falsework:begin");
    expect(agents).toContain("## Code standards");
  });

  it("syncs the failure mode for both agents and detects stale hooks", async () => {
    await init({ directory: root, name: "policy", yes: true }, scriptedPrompter([]));
    const path = join(root, "project.yaml");
    const original = await readFile(path, "utf8");
    expect(original).toContain("failureMode: closed");
    for (const file of [".claude/settings.json", ".agents/hooks.json"]) {
      const config = await readFile(join(root, file), "utf8");
      expect(config).toContain("pre-tool-use --fail-closed");
      expect(config).toContain("stop --fail-closed");
      expect(config.match(/--fail-closed/g)).toHaveLength(2);
    }
    await writeFile(path, original.replace("failureMode: closed", "failureMode: open"));
    expect(await failing(root)).toContain("agent-files");
    await sync(root, undefined);
    expect(await agentHooksInstalled(root, "open")).toBe(true);
    expect(await antigravityHooksInstalled(root, "open")).toBe(true);
    expect(await failing(root)).toEqual([]);

    await writeFile(path, original.replace("failureMode: closed", "failureMode: typo"));
    await expect(sync(root, undefined)).rejects.toThrow(/hooks.failureMode/);
    expect(await agentHooksInstalled(root, "open")).toBe(true);
    await writeFile(path, "name: legacy\n");
    await sync(root, undefined);
    expect((await loadContext(root)).manifest.hooks.failureMode).toBe("open");
    expect(await failing(root)).toEqual([]);
  });

  it("refreshes Falsework-owned files on sync without touching the rest", async () => {
    await init({ directory: root, name: "refresh", yes: true }, scriptedPrompter([]));
    const agentsPath = join(root, "AGENTS.md");
    const guidePath = join(root, ".falsework", "phases", "architecture.md");
    const agents = await readFile(agentsPath, "utf8");
    await writeFile(
      agentsPath,
      agents
        .replace("## Code standards", "## Code standards\n\nTeam note.")
        .replace("call `status`", "run an old command"),
    );
    await writeFile(guidePath, "stale guide\n");
    await mkdir(join(root, ".falsework", "gates"), { recursive: true });
    await writeFile(join(root, ".falsework", "gates", "README.md"), "old\n");
    await writeFile(join(root, ".falsework", "gates", ".pending.json"), "{}\n");
    await sync(root, undefined);
    expect(existsSync(join(root, ".falsework", "gates"))).toBe(false);
    const refreshed = await readFile(agentsPath, "utf8");
    expect(refreshed).toContain("Team note.");
    expect(refreshed).toContain("call `status`");
    expect(refreshed).not.toContain("run an old command");
    expect(await readFile(guidePath, "utf8")).toContain("# Phase 2: Architecture");
  });

  it("marks projects with existing code as adopted", async () => {
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "app.js"), "export const app = 1;\n");
    await init({ directory: root, name: "legacy", yes: true }, scriptedPrompter([]));
    const context = await loadContext(root);
    expect(context.state.adopted).toBe(true);
    expect(await failing(root)).toEqual([]);
  });

  it("refuses to eject before the last phase without --force", async () => {
    await init({ directory: root, name: "early", yes: true }, scriptedPrompter([]));
    await expect(eject({ directory: root, force: false })).rejects.toThrow(/discovery phase/);
  });

  it("ejects only after the human confirms", async () => {
    await init({ directory: root, name: "done", yes: true }, scriptedPrompter([]));
    const context = await loadContext(root);
    context.state.stage = "complete";
    const { saveState } = await import("../src/core/state.js");
    await saveState(root, context.state);
    expect(await eject({ directory: root, force: false, confirm: async () => false })).toBe(1);
    expect(existsSync(join(root, ".falsework"))).toBe(true);
    expect(await eject({ directory: root, force: false, confirm: async () => true })).toBe(0);
    expect(existsSync(join(root, ".falsework"))).toBe(false);
  });
});
