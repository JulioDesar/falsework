import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { useStandardErrorForOutput } from "../core/ui.js";
import { VERSION } from "../core/version.js";
import { adr } from "./adr.js";
import { check } from "./check.js";
import { registerHumanTools } from "./mcp-human.js";
import { inProject, PROJECT, SLICE_NAME, type ProjectInput } from "./mcp-shared.js";
import { slice } from "./slice.js";
import { status } from "./status.js";

export { STALE_SERVER } from "./mcp-shared.js";

function registerAgentTools(server: McpServer, start: string): void {
  server.registerTool(
    "status",
    {
      title: "Project status",
      description: "Current phase, rule violations and open exit criteria. Call it at the start of every session.",
      inputSchema: PROJECT,
    },
    inProject(server, start, (directory) => status(directory)),
  );
  server.registerTool(
    "check",
    {
      title: "Check the rules",
      description: "Run every Falsework rule. Call it before reporting a task as done.",
      inputSchema: PROJECT,
    },
    inProject(server, start, (directory) => check({ directory, json: false, exit: true })),
  );
  server.registerTool(
    "adr",
    {
      title: "New decision record",
      description: "Create a proposed ADR in docs/decisions. Fill it, then the human accepts it.",
      inputSchema: {
        ...PROJECT,
        title: z.string().describe("Decision title, for example Use PostgreSQL"),
        dependencies: z.array(z.string()).optional().describe("Libraries this decision introduces"),
      },
    },
    inProject(
      server,
      start,
      (directory, input: ProjectInput & { title: string; dependencies?: string[] | undefined }) =>
        adr(directory, input.title, (input.dependencies ?? []).join(",")),
    ),
  );
}

function registerSliceTools(server: McpServer, start: string): void {
  server.registerTool(
    "slice_start",
    {
      title: "Start a slice",
      description: "Create a git worktree and branch for one slice of work. Open a new agent session there.",
      inputSchema: SLICE_NAME,
    },
    inProject(server, start, (directory, input: ProjectInput & { name: string }) =>
      slice({ directory, action: "start", name: input.name, merge: false, runCommands: false }),
    ),
  );
  server.registerTool(
    "slice_list",
    { title: "List slices", description: "Show the open slices and their state.", inputSchema: PROJECT },
    inProject(server, start, (directory) =>
      slice({ directory, action: "list", name: undefined, merge: false, runCommands: false }),
    ),
  );
  server.registerTool(
    "slice_finish",
    {
      title: "Verify a slice",
      description: "Check that a slice is committed, specified and passing. Does not merge.",
      inputSchema: SLICE_NAME,
    },
    inProject(server, start, (directory, input: ProjectInput & { name: string }) =>
      slice({ directory, action: "finish", name: input.name, merge: false, runCommands: true }),
    ),
  );
}

export function createMcpServer(start: string): McpServer {
  const server = new McpServer(
    { name: "falsework", version: VERSION },
    {
      instructions:
        "Falsework keeps this project on track. Pass `project` with the absolute path of the workspace root on every call. Call `status` at the start of a session and `check` before saying a task is done. Tools marked (human) show a form to the human: never answer or suggest answers for them.",
    },
  );
  registerAgentTools(server, start);
  registerSliceTools(server, start);
  registerHumanTools(server, start);
  return server;
}

export async function serveMcp(directory: string, transport?: Transport): Promise<void> {
  useStandardErrorForOutput();
  const server = createMcpServer(process.env.CLAUDE_PROJECT_DIR ?? directory);
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  await server.connect(transport ?? new StdioServerTransport());
}
