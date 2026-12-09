import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FalseworkError } from "../core/errors.js";
import { captureOutput } from "../core/ui.js";
import { buildChanged, currentBuild } from "../core/version.js";
import { findProjectRoot } from "../core/agent-session.js";

export class HumanInputPending extends FalseworkError {}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

export function reply(text: string, isError = false): ToolResult {
  return { content: [{ type: "text", text: text || "Done." }], isError };
}

const STARTED_BUILD = currentBuild();

export const STALE_SERVER =
  "Falsework was rebuilt or updated after this MCP server started, so this server is still running the old code and will not run the tool. Ask the human to restart the falsework MCP server (or the AI tool), then call the tool again.";

export async function run(action: () => Promise<unknown>): Promise<ToolResult> {
  if (buildChanged(STARTED_BUILD, currentBuild())) {
    return reply(STALE_SERVER, true);
  }
  try {
    const { value, output } = await captureOutput(action);
    return reply(output, typeof value === "number" && value !== 0);
  } catch (error) {
    if (error instanceof FalseworkError) {
      return reply(error.message, !(error instanceof HumanInputPending));
    }
    throw error;
  }
}

async function rootsFromClient(server: McpServer): Promise<string[]> {
  if (server.server.getClientCapabilities()?.roots === undefined) {
    return [];
  }
  try {
    const { roots } = await server.server.listRoots();
    return roots.filter((root) => root.uri.startsWith("file://")).map((root) => fileURLToPath(root.uri));
  } catch {
    return [];
  }
}

async function projectDirectory(server: McpServer, start: string, hint: string | undefined): Promise<string> {
  const candidates = [hint, start, ...(await rootsFromClient(server))].filter(
    (candidate): candidate is string => candidate !== undefined && candidate.trim() !== "",
  );
  for (const candidate of candidates) {
    const found = findProjectRoot(candidate);
    if (found !== null) {
      return found;
    }
  }
  throw new FalseworkError(
    [
      "No Falsework project found. Call the tool again with `project` set to the absolute path of the workspace root (the folder that contains .falsework).",
      `Looked in: ${candidates.join(", ") || "nothing"}.`,
      "If the project has no .falsework folder yet, the human runs `falsework init` there first.",
    ].join("\n"),
  );
}

export interface ProjectInput {
  project?: string | undefined;
}

export type Handler<T> = (directory: string, input: T) => Promise<unknown>;

export function inProject<T extends ProjectInput>(
  server: McpServer,
  start: string,
  handler: Handler<T>,
): (input: T) => Promise<ToolResult> {
  return (input) => run(async () => handler(await projectDirectory(server, start, input.project), input));
}

export const PROJECT = {
  project: z
    .string()
    .optional()
    .describe("Absolute path of the workspace root, the folder that contains .falsework. Always pass it."),
};
export const SLICE_NAME = { ...PROJECT, name: z.string().describe("Slice name, for example pdf-export") };
