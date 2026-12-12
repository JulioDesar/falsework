import { describe, expect, it } from "vitest";
import { matchesPattern, slugify } from "../src/core/adr.js";
import { checklistProblems } from "../src/checks/exit-criteria.js";
import { stripFalseworkBlock } from "../src/commands/eject.js";
import { normalizeManifest } from "../src/core/manifest.js";
import { isPast, nextStage, phasesFor } from "../src/core/phases.js";
import { render, targetPath } from "../src/core/templates.js";
import { buildChanged, escapeRegExp, PACKAGE_NAME } from "../src/core/version.js";
import { mcpLaunch } from "../src/core/mcp-config.js";
import { packageManager, renderCiWorkflow } from "../src/presets/package-manager.js";

describe("phases", () => {
  it("skips hardening and release for prototypes", () => {
    expect(phasesFor("prototype")).toEqual(["discovery", "architecture", "foundation", "delivery"]);
    expect(nextStage("foundation", "prototype")).toBe("delivery");
    expect(nextStage("delivery", "prototype")).toBe("complete");
  });

  it("orders stages", () => {
    expect(isPast("foundation", "architecture")).toBe(true);
    expect(isPast("architecture", "architecture")).toBe(false);
    expect(isPast("complete", "release")).toBe(true);
  });
});

describe("templates", () => {
  it("maps dot- segments to dotfiles", () => {
    expect(targetPath("dot-github/workflows/ci.yml")).toBe(".github/workflows/ci.yml");
    expect(targetPath("docs/dot-keep")).toBe("docs/.keep");
  });

  it("renders known variables and leaves others intact", () => {
    expect(render("{{name}} ${{ secrets.TOKEN }} {{missing}}", { name: "app" })).toBe(
      "app ${{ secrets.TOKEN }} {{missing}}",
    );
  });
});

describe("adr helpers", () => {
  it("slugifies titles with accents", () => {
    expect(slugify("Usar PostgreSQL & Prisma (versão 6)")).toBe("usar-postgresql-prisma-versao-6");
  });

  it("matches wildcard dependency patterns", () => {
    expect(matchesPattern("@types/node", "@types/*")).toBe(true);
    expect(matchesPattern("react-dom", "react")).toBe(false);
  });
});

describe("checklists", () => {
  it("reports unchecked items and n/a without reason", () => {
    const text = ["- [x] done", "- [ ] open item", "- [~] n/a: no uploads", "- [~] skipped"].join("\n");
    expect(checklistProblems(text, "security")).toEqual([
      "security:2 open item",
      "security:4 marked n/a without a reason",
    ]);
  });
});

describe("manifest", () => {
  it("requires explicit environment file names and removes duplicates", () => {
    expect(normalizeManifest({ name: "legacy" }).manifest.slices.copyEnvFiles).toEqual([]);
    const slices = { copyEnvFiles: [".env", ".env.test.local", ".env"] };
    expect(normalizeManifest({ name: "app", slices }).manifest.slices.copyEnvFiles).toEqual([
      ".env",
      ".env.test.local",
    ]);
  });

  it.for([
    ".env",
    null,
    [42],
    [".env", ".env.*"],
    [".env.example"],
    ["../.env"],
    [".env.local/other"],
    [".env.local\\other"],
    [".env.local:stream"],
    ["credentials.json"],
  ])("rejects invalid slice file lists %j", (copyEnvFiles) => {
    expect(() => normalizeManifest({ name: "app", slices: { copyEnvFiles } })).toThrow(/slices.copyEnvFiles/);
  });

  it("normalizes paths and reports invalid layer rules", () => {
    const { manifest, issues } = normalizeManifest({
      name: "app",
      paths: { source: "lib" },
      architecture: { forbidden: [{ from: "domain" }] },
    });
    expect(manifest.paths.source).toEqual(["lib"]);
    expect(manifest.paths.tests).toEqual(["tests"]);
    expect(issues).toEqual(['architecture.forbidden[0] needs "from" and "to"']);
  });

  it("requires a name", () => {
    expect(normalizeManifest({}).issues).toContain("name is required");
  });
});

describe("eject", () => {
  it("removes only the Falsework block from AGENTS.md", () => {
    const text =
      "# AGENTS\n\nKeep me.\n\n<!-- falsework:begin -->\n\n## Falsework\nTemporary.\n<!-- falsework:end -->\n";
    expect(stripFalseworkBlock(text)).toBe("# AGENTS\n\nKeep me.\n");
  });
});

describe("package managers", () => {
  it("renders CI with the declared manager", () => {
    const workflow = renderCiWorkflow(packageManager("pnpm@9"));
    expect(workflow).toContain("pnpm/action-setup@v4");
    expect(workflow).toContain("pnpm install --frozen-lockfile");
    expect(workflow).toContain("- run: pnpm lint");
  });

  it("falls back to npm", () => {
    expect(packageManager("TBD").run("test")).toBe("npm test");
  });
});

describe("stale MCP server detection", () => {
  it("notices a rebuild or a new version", () => {
    const started = { version: "0.4.2", builtAt: 100 };
    expect(buildChanged(started, { version: "0.4.2", builtAt: 100 })).toBe(false);
    expect(buildChanged(started, { version: "0.4.2", builtAt: 200 })).toBe(true);
    expect(buildChanged(started, { version: "0.4.3", builtAt: 100 })).toBe(true);
  });
});

describe("publishing", () => {
  const published = "/home/u/.npm/_npx/abc/node_modules/@falsework/cli/dist/cli.js";

  it("reads the package name from package.json", () => {
    expect(PACKAGE_NAME).toBe("@falsework/cli");
    expect(new RegExp(escapeRegExp(PACKAGE_NAME)).test("npx @falsework/cli@1.0.0")).toBe(true);
  });

  it("wraps npx with cmd on Windows", () => {
    expect(mcpLaunch(published, "win32")).toEqual({
      command: "cmd",
      args: ["/c", "npx", "--yes", expect.stringMatching(/^@falsework\/cli@/), "mcp"],
    });
    expect(mcpLaunch(published, "linux").command).toBe("npx");
    expect(mcpLaunch("C:/dev/falsework/dist/cli.js", "win32")).toEqual({
      command: "node",
      args: ["C:/dev/falsework/dist/cli.js", "mcp"],
    });
  });
});
