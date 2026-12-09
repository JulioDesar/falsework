import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { init } from "../src/commands/init.js";
import {
  askChatConfirmation,
  consumeChatApproval,
  handleHumanReply,
  PENDING_FILE,
  startChatGate,
} from "../src/core/chat-steps.js";
import { loadContext } from "../src/core/context.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };
const GOOD = "The human explains this in their own words with enough detail to pass";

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

  it("runs a gate from Claude Code prompt submissions", async () => {
    await startChatGate(await loadContext(root), "discovery");
    expect(await reply("sim", "submission")).toMatch(/did not accept[\s\S]*what problem does this project solve/);
    expect(await reply("? o que é escopo", "submission")).toMatch(/asked something before answering/);
    expect(await reply(GOOD, "submission")).toMatch(/recorded the answer[\s\S]*deliberately NOT do/);
    expect(await reply(`${GOOD}.`, "submission")).toMatch(/recorded/);
    expect(await reply(`${GOOD}!`, "submission")).toMatch(/passed the discovery gate/);
    const context = await loadContext(root);
    expect(context.state.gates.discovery).toBeDefined();
    expect(await readFile(join(root, ".falsework", "gates", "discovery.md"), "utf8")).toContain(GOOD);
    expect(existsSync(join(root, PENDING_FILE))).toBe(false);
  });

  it("reads Antigravity invocations once per human message", async () => {
    await startChatGate(await loadContext(root), "discovery");
    expect(await reply("sim, pode dar o gate", "invocation")).toBeNull();
    expect(await reply("sim, pode dar o gate", "invocation")).toBeNull();
    expect(await reply(GOOD, "invocation")).toMatch(/recorded the answer/);
    expect(await reply(GOOD, "invocation")).toBeNull();
    expect(await reply(`${GOOD}.`, "invocation")).toMatch(/recorded the answer/);
  });

  it("cancels on request without saving", async () => {
    await startChatGate(await loadContext(root), "discovery");
    expect(await reply("cancelar", "submission")).toMatch(/cancelled/);
    expect((await loadContext(root)).state.gates.discovery).toBeUndefined();
    expect(await reply(GOOD, "submission")).toBeNull();
  });

  it("gives up after three weak answers", async () => {
    await startChatGate(await loadContext(root), "discovery");
    await reply("ok", "submission");
    await reply("sim", "submission");
    expect(await reply("talvez", "submission")).toMatch(/not passed after three attempts/);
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
    await writeFile(join(root, "noop"), "");
  });
});
