import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema, type ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { init } from "../src/commands/init.js";
import { createMcpServer } from "../src/commands/mcp.js";
import { loadContext } from "../src/core/context.js";
import { MCP_FILES, withFalseworkServer, withoutFalseworkServer } from "../src/core/mcp-config.js";

const prompter = { interactive: false, ask: async () => "", close: () => undefined };

type Responder = (message: string) => ElicitResult;

interface Session {
  client: Client;
  messages: string[];
  call: (name: string, args?: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>;
}

async function connect(root: string, responder: Responder | null, serverStart = root): Promise<Session> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createMcpServer(serverStart).connect(serverTransport);
  const client = new Client(
    { name: "test-client", version: "1.0.0" },
    { capabilities: responder ? { elicitation: {} } : {} },
  );
  const messages: string[] = [];
  if (responder !== null) {
    client.setRequestHandler(ElicitRequestSchema, async (request) => {
      const message = String(request.params.message);
      messages.push(message);
      return responder(message);
    });
  }
  await client.connect(clientTransport);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as {
      content: { text: string }[];
      isError?: boolean;
    };
    return { text: result.content.map((part) => part.text).join("\n"), isError: result.isError === true };
  };
  return { client, messages, call };
}

describe("MCP server", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "falsework-mcp-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await init({ directory: root, name: "chat-app", yes: true }, prompter);
    const product = join(root, "docs", "product.md");
    await writeFile(product, (await readFile(product, "utf8")).replace(/<!--\s*fill:[\s\S]*?-->/g, "Filled."));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("lists the agent and human tools", async () => {
    const { client } = await connect(root, null);
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual(
      ["adr", "advance", "check", "eject", "slice_finish", "slice_list", "slice_merge", "slice_start", "status"].sort(),
    );
  });

  it("reports status and rules as text", async () => {
    const { call } = await connect(root, null);
    expect((await call("status")).text).toContain("Current phase: Discovery");
    const check = await call("check");
    expect(check.isError).toBe(false);
    expect(check.text).toContain("All rules pass.");
  });

  it("advances only after the human confirms in the form", async () => {
    const declined = await connect(root, () => ({ action: "accept", content: { confirm: false } }));
    const stay = await declined.call("advance");
    expect(stay.isError).toBe(true);
    expect(declined.messages[0]).toContain("Move the project to Architecture?");
    expect((await loadContext(root)).state.stage).toBe("discovery");

    const approved = await connect(root, () => ({ action: "accept", content: { confirm: true } }));
    expect((await approved.call("advance")).isError).toBe(false);
    expect((await loadContext(root)).state.stage).toBe("architecture");
  });

  it("switches to the chat when the form is closed", async () => {
    const session = await connect(root, () => ({ action: "cancel" }));
    const result = await session.call("advance");
    expect(result.isError).toBe(false);
    expect(result.text).toContain("Move the project to Architecture? (sim/não)");
    expect((await loadContext(root)).state.stage).toBe("discovery");
  });

  it("uses the chat when the client cannot show forms", async () => {
    const { call } = await connect(root, null);
    expect((await call("advance")).text).toContain("(sim/não)");
  });

  it("falls back to the terminal without forms or chat hooks", async () => {
    const other = await mkdtemp(join(tmpdir(), "falsework-mcp-cursor-"));
    await init({ directory: other, name: "cursor-only", yes: true, agents: "cursor" }, prompter);
    const product = join(other, "docs", "product.md");
    await writeFile(product, (await readFile(product, "utf8")).replace(/<!--\s*fill:[\s\S]*?-->/g, "Filled."));
    const { call } = await connect(other, null);
    const result = await call("advance");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("in a terminal");
    await rm(other, { recursive: true, force: true });
  });

  it("does not ask for confirmation while exit criteria fail", async () => {
    await writeFile(join(root, "docs", "product.md"), "# Product\n\n<!-- fill: problem -->\n");
    const session = await connect(root, () => ({ action: "accept", content: { confirm: true } }));
    const result = await session.call("advance");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("docs/product.md is complete");
    expect(session.messages).toEqual([]);
  });

  it("finds the project from the path the agent passes when started elsewhere", async () => {
    const session = await connect(root, () => ({ action: "accept", content: { confirm: true } }), tmpdir());
    const lost = await session.call("status");
    expect(lost.isError).toBe(true);
    expect(lost.text).toContain("`project` set to the absolute path");
    expect((await session.call("status", { project: root })).text).toContain("Current phase: Discovery");
    expect((await session.call("check", { project: join(root, "docs") })).isError).toBe(false);
    expect((await session.call("advance", { project: root })).isError).toBe(false);
  });

  it("creates ADRs from the chat", async () => {
    const { call } = await connect(root, null);
    const result = await call("adr", { title: "Use PostgreSQL", dependencies: ["pg"] });
    expect(result.text).toContain("docs/decisions/0001-use-postgresql.md");
    expect(await readFile(join(root, "docs", "decisions", "0001-use-postgresql.md"), "utf8")).toContain('- "pg"');
  });
});

describe("MCP configuration files", () => {
  const launch = { command: "node", args: ["/x/cli.js", "mcp"] };

  it("adds Falsework next to the user's servers and removes only it", () => {
    const own = JSON.stringify({ mcpServers: { github: { command: "gh-mcp" } } });
    const merged = JSON.parse(withFalseworkServer(own, MCP_FILES.claude, launch));
    expect(merged.mcpServers.github).toEqual({ command: "gh-mcp" });
    expect(merged.mcpServers.falsework).toEqual(launch);
    expect(JSON.parse(withoutFalseworkServer(JSON.stringify(merged), MCP_FILES.claude) ?? "{}")).toEqual(
      JSON.parse(own),
    );
  });

  it("uses the VS Code format for Copilot", () => {
    const config = JSON.parse(withFalseworkServer(null, MCP_FILES.copilot, launch));
    expect(config.servers.falsework).toEqual({ type: "stdio", ...launch });
  });

  it("deletes the file when Falsework was the only entry", () => {
    expect(
      withoutFalseworkServer(withFalseworkServer(null, MCP_FILES.antigravity, launch), MCP_FILES.antigravity),
    ).toBeNull();
  });
});
