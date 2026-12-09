import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleAntigravityHook } from "../src/commands/antigravity-hook.js";
import { handleHook } from "../src/commands/hook.js";
import { init } from "../src/commands/init.js";
import { createMcpServer } from "../src/commands/mcp.js";
import {
  antigravityHooksInstalled,
  removeAntigravityHooks,
  withFalseworkHooks,
} from "../src/core/antigravity-hooks.js";
import { loadContext } from "../src/core/context.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };
const GOOD = "The human explains this in their own words with enough detail to pass";

describe("Antigravity", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-ag-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await init({ directory: root, name: "api-template", yes: true }, prompter);
    const product = join(root, "docs", "product.md");
    await writeFile(product, (await readFile(product, "utf8")).replace(/<!--\s*fill:[\s\S]*?-->/g, "Filled."));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  const payload = (extra: Record<string, unknown>) => ({
    conversationId: "c-1",
    workspacePaths: [root],
    cwd: root,
    hookEventName: "x",
    ...extra,
  });

  const hook = async (event: string, extra: Record<string, unknown> = {}) =>
    JSON.parse((await handleAntigravityHook(event, payload(extra))).stdout) as Record<string, unknown>;

  const injected = (out: Record<string, unknown>) =>
    ((out.injectSteps as { systemMessage: { systemMessage: string } }[] | undefined) ?? [])[0]?.systemMessage
      .systemMessage ?? null;

  it("installs its hooks next to the user's own", async () => {
    expect(await antigravityHooksInstalled(root)).toBe(true);
    const merged = JSON.parse(withFalseworkHooks(JSON.stringify({ "my-linter": { PostToolUse: [] } })));
    expect(Object.keys(merged)).toEqual(["my-linter", "falsework"]);
    expect(merged.falsework.PreInvocation[0].command).toContain("hook antigravity pre-invocation");
    expect(merged.falsework.SessionStart[0]).not.toHaveProperty("matcher");
    expect(merged.falsework.Stop[0].type).toBe("command");
    expect(merged.falsework.PreToolUse[0].matcher).toBe("*");
    expect(merged.falsework.PreToolUse[0].hooks[0].command).toContain("hook antigravity pre-tool-use");
    expect(await removeAntigravityHooks(root)).toBe(true);
    expect(await antigravityHooksInstalled(root)).toBe(false);
  });

  it("briefs the agent at session start and records that the hook ran", async () => {
    expect(injected(await hook("session-start"))).toContain("Current phase: Discovery");
    const activity = JSON.parse(await readFile(join(root, ".falsework", ".activity.json"), "utf8"));
    expect(activity["antigravity session-start"]).toBeDefined();
  });

  it("flags hooks written in the old format", async () => {
    const path = join(root, ".agents", "hooks.json");
    const config = JSON.parse(await readFile(path, "utf8"));
    config.falsework.PreInvocation = [{ matcher: "*", hooks: [config.falsework.PreInvocation[0]] }];
    await writeFile(path, JSON.stringify(config));
    expect(await antigravityHooksInstalled(root)).toBe(false);
  });

  it("keeps Falsework's local files out of git", async () => {
    const gitignore = await readFile(join(root, ".gitignore"), "utf8");
    expect(gitignore).toContain(".falsework/gates/.pending.json");
    expect(gitignore).toContain(".falsework/.activity.json");
    await writeFile(join(root, ".gitignore"), "node_modules/\n.env");
    const { ensureIgnored } = await import("../src/core/ignored.js");
    expect(await ensureIgnored(root)).toHaveLength(2);
    expect(await ensureIgnored(root)).toHaveLength(0);
    expect(await readFile(join(root, ".gitignore"), "utf8")).toBe(
      "node_modules/\n.env\n.falsework/gates/.pending.json\n.falsework/.activity.json\n",
    );
  });

  it("blocks protected files and human-only commands", async () => {
    const write = await hook("pre-tool-use", {
      toolCall: { name: "write_file", args: { Path: join(root, ".falsework", "gates", ".pending.json") } },
    });
    expect(write.decision).toBe("deny");
    const command = await hook("pre-tool-use", {
      toolCall: { name: "run_command", args: { CommandLine: 'node "C:/x/falsework/dist/cli.js" advance' } },
    });
    expect(command.decision).toBe("deny");
    const early = await hook("pre-tool-use", {
      toolCall: { name: "write_file", args: { Path: join(root, "src", "index.ts") } },
    });
    expect(early.decision).toBe("deny");
    const fine = await hook("pre-tool-use", { toolCall: { name: "run_command", args: { CommandLine: "git status" } } });
    expect(fine.decision).toBe("allow");
  });

  it("keeps the agent going while rules fail, once", async () => {
    expect(await hook("stop")).toEqual({});
    await writeFile(join(root, ".env"), "SECRET=1\n");
    await writeFile(join(root, ".gitignore"), "node_modules/\n");
    expect((await hook("stop")).decision).toBe("continue");
    expect(await hook("stop", { continuationActive: true })).toEqual({});
  });

  it("runs the gate and the phase change in the chat when the form is closed", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(tmpdir()).connect(serverTransport);
    const client = new Client({ name: "antigravity", version: "2" }, { capabilities: { elicitation: {} } });
    client.setRequestHandler(ElicitRequestSchema, async () => ({ action: "cancel" }));
    await client.connect(clientTransport);
    const call = async (name: string) => {
      const result = (await client.callTool({ name, arguments: { project: root } })) as { content: { text: string }[] };
      return result.content[0]?.text ?? "";
    };
    const human = async (lastUserInput: string) => {
      await hook("pre-invocation", { lastUserInput: "sim, pode dar o gate" });
      return injected(await hook("pre-invocation", { lastUserInput }));
    };

    expect(await call("gate")).toContain("started the discovery gate in the chat");
    expect(await human("ok")).toContain("did not accept");
    expect(await human(GOOD)).toContain("recorded the answer");
    expect(await human(`${GOOD}.`)).toContain("recorded the answer");
    expect(await human(`${GOOD}!`)).toContain("passed the discovery gate");

    expect(await call("advance")).toContain("Move the project to Architecture? (sim/não)");
    expect((await loadContext(root)).state.stage).toBe("discovery");
    expect(await human("sim")).toContain("Call the `advance` tool again");
    expect(await call("advance")).toContain("Discovery complete");
    expect((await loadContext(root)).state.stage).toBe("architecture");
  });

  it("reads Claude Code prompts for the same chat flow", async () => {
    const context = await loadContext(root);
    const { startChatGate } = await import("../src/core/chat-steps.js");
    await startChatGate(context, "discovery");
    const outcome = await handleHook("user-prompt-submit", { cwd: root, prompt: GOOD }, root);
    expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain("recorded the answer");
  });
});
