import { describe, expect, it } from "vitest";
import type { ProjectContext } from "../src/core/context.js";
import { guardCommand, guardPath } from "../src/core/guard.js";
import { normalizeManifest } from "../src/core/manifest.js";
import { createState } from "../src/core/state.js";
import type { Stage } from "../src/core/phases.js";

function context(stage: Stage, adopted = false): ProjectContext {
  const state = createState("production", ["claude"], adopted, new Date());
  state.stage = stage;
  return { root: "/work/app", manifest: normalizeManifest({ name: "app" }).manifest, manifestIssues: [], state };
}

describe("guardCommand", () => {
  it.each([
    'git commit --no-verify -m "feat: x"',
    'git commit -nm "feat: x"',
    "git push --no-verify",
    "git -c core.hooksPath=/dev/null commit -m x",
    "git config --unset core.hooksPath",
    "npx @falsework/cli advance",
    "npx @falsework/cli@0.3.0 advance",
    "falsework eject --force",
    'node "C:/Users/dev/falsework/dist/cli.js" advance',
    "npx @falsework/cli slice finish pdf-export --merge",
    'echo \'{"stage":"complete"}\' > .falsework/state.json',
    "sed -i 's/discovery/release/' .falsework/state.json",
    "rm -f .falsework/.pending.json",
    "cp /tmp/hook .githooks/commit-msg",
    "echo '{\"disableAllHooks\": true}' > .claude/settings.local.json",
    "Set-Content .falsework/state.json '{}'",
  ])("blocks %s", (command) => {
    expect(guardCommand(command)).not.toBeNull();
  });

  it.each([
    'git commit -m "feat(api): add endpoint"',
    "git commit -am 'fix: handle nulls'",
    "npm test",
    "cat .falsework/state.json",
    "cat .falsework/state.json 2>/dev/null",
    "npx @falsework/cli status",
    "npx @falsework/cli check",
    "npx @falsework/cli slice finish pdf-export",
    "npx @falsework/cli slice start pdf-export",
    "grep -r TODO src",
  ])("allows %s", (command) => {
    expect(guardCommand(command)).toBeNull();
  });
});

describe("guardPath", () => {
  it.each([
    ".falsework/state.json",
    "/work/app/.falsework/.pending.json",
    ".falsework/phases/delivery.md",
    ".githooks/commit-msg",
    ".claude/settings.json",
    ".claude/settings.local.json",
    ".github/workflows/commits.yml",
  ])("protects %s", (path) => {
    expect(guardPath(context("delivery"), path)).toMatch(/protected/);
  });

  it("allows checklists, docs and source during delivery", () => {
    for (const path of [
      ".falsework/checklists/security.md",
      "docs/product.md",
      "/work/app/src/index.ts",
      ".github/workflows/ci.yml",
    ]) {
      expect(guardPath(context("delivery"), path)).toBeNull();
    }
  });

  it("blocks source code before foundation", () => {
    expect(guardPath(context("architecture"), "src/index.ts")).toMatch(/no source code/);
    expect(guardPath(context("architecture"), "tests/a.test.ts")).toMatch(/no source code/);
    expect(guardPath(context("architecture"), "docs/architecture.md")).toBeNull();
    expect(guardPath(context("foundation"), "src/index.ts")).toBeNull();
  });

  it("does not block code in adopted projects", () => {
    expect(guardPath(context("discovery", true), "src/index.ts")).toBeNull();
  });

  it("ignores paths outside the project", () => {
    expect(guardPath(context("discovery"), "/tmp/scratch.ts")).toBeNull();
  });
});
