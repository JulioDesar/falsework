import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { init } from "../src/commands/init.js";
import { askChatConfirmation, consumeChatApproval, handleHumanReply, PENDING_FILE } from "../src/core/chat-steps.js";
import { loadContext } from "../src/core/context.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };

describe("chat replies", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-chat-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await init({ directory: root, name: "chat", yes: true }, prompter);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  const reply = async (text: string, source: "submission" | "invocation") =>
    handleHumanReply(await loadContext(root), text, source);

  it("reads Antigravity invocations once per human message", async () => {
    await askChatConfirmation(root, "advance", "Move to Architecture?");
    expect(await reply("pode avançar", "invocation")).toBeNull();
    expect(await reply("pode avançar", "invocation")).toBeNull();
    expect(await reply("talvez", "invocation")).toMatch(/not a clear yes or no/);
    expect(await reply("talvez", "invocation")).toBeNull();
    expect(await reply("sim", "invocation")).toMatch(/call the `advance` tool again/i);
    expect(await consumeChatApproval(root, "advance", new Date())).toBe(true);
    expect(existsSync(join(root, PENDING_FILE))).toBe(false);
  });

  it("ignores messages when nothing is pending", async () => {
    expect(await reply("sim", "submission")).toBeNull();
  });

  it("confirms an action only with a clear yes from the human", async () => {
    const now = new Date();
    expect(await consumeChatApproval(root, "advance", now)).toBe(false);
    expect(await askChatConfirmation(root, "advance", "Move to Architecture?")).toContain("(sim/não)");
    expect(await reply("hmm", "submission")).toMatch(/not a clear yes or no/);
    expect(await consumeChatApproval(root, "slice_merge:x", now)).toBe(false);
    expect(await reply("Sim, pode", "submission")).toMatch(/call the `advance` tool again/i);
    expect(await consumeChatApproval(root, "slice_merge:x", now)).toBe(false);
    expect(await consumeChatApproval(root, "advance", now)).toBe(true);
    expect(await consumeChatApproval(root, "advance", now)).toBe(false);
  });

  it("forgets stale approvals", async () => {
    await askChatConfirmation(root, "advance", "Move?");
    await reply("sim", "submission");
    expect(await consumeChatApproval(root, "advance", new Date(Date.now() + 60 * 60 * 1000))).toBe(false);
  });

  it("ignores a declined confirmation", async () => {
    await askChatConfirmation(root, "advance", "Move?");
    expect(await reply("não", "submission")).toMatch(/declined/);
    expect(await consumeChatApproval(root, "advance", new Date())).toBe(false);
  });
});
