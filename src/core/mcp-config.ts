import { rm } from "node:fs/promises";
import { join } from "node:path";
import { CLI_ENTRY, isPublishedInstall } from "./agent-hooks.js";
import { readTextIfExists, writeText } from "./fs.js";
import type { AgentTarget } from "./state.js";
import { PACKAGE_SPEC } from "./version.js";

const SERVER_NAME = "falsework";

interface McpFile {
  path: string;
  key: "mcpServers" | "servers";
  stdioType: boolean;
}

export const MCP_FILES: Record<AgentTarget, McpFile> = {
  claude: { path: ".mcp.json", key: "mcpServers", stdioType: false },
  cursor: { path: ".cursor/mcp.json", key: "mcpServers", stdioType: false },
  copilot: { path: ".vscode/mcp.json", key: "servers", stdioType: true },
  gemini: { path: ".gemini/settings.json", key: "mcpServers", stdioType: false },
  antigravity: { path: ".agents/mcp_config.json", key: "mcpServers", stdioType: false },
};

interface Launch {
  command: string;
  args: string[];
}

export function mcpLaunch(entry = CLI_ENTRY, platform: NodeJS.Platform = process.platform): Launch {
  if (!isPublishedInstall(entry)) {
    return { command: "node", args: [entry, "mcp"] };
  }
  const npx = ["--yes", PACKAGE_SPEC, "mcp"];
  return platform === "win32" ? { command: "cmd", args: ["/c", "npx", ...npx] } : { command: "npx", args: npx };
}

type Json = Record<string, unknown>;

function parse(text: string | null): Json {
  return text === null || text.trim() === "" ? {} : (JSON.parse(text) as Json);
}

function servers(config: Json, key: string): Json {
  const value = config[key];
  return typeof value === "object" && value !== null ? (value as Json) : {};
}

function serialize(config: Json): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function withFalseworkServer(text: string | null, file: McpFile, launch = mcpLaunch()): string {
  const config = parse(text);
  const entry = file.stdioType ? { type: "stdio", ...launch } : launch;
  return serialize({ ...config, [file.key]: { ...servers(config, file.key), [SERVER_NAME]: entry } });
}

export function withoutFalseworkServer(text: string | null, file: McpFile): string | null {
  const config = parse(text);
  const remaining = Object.fromEntries(
    Object.entries(servers(config, file.key)).filter(([name]) => name !== SERVER_NAME),
  );
  const rest = Object.fromEntries(Object.entries(config).filter(([key]) => key !== file.key));
  const result = Object.keys(remaining).length > 0 ? { ...rest, [file.key]: remaining } : rest;
  return Object.keys(result).length === 0 ? null : serialize(result);
}

export async function writeMcpConfigs(root: string, targets: AgentTarget[]): Promise<string[]> {
  const written: string[] = [];
  for (const target of targets) {
    const file = MCP_FILES[target];
    const path = join(root, file.path);
    const current = await readTextIfExists(path);
    const next = withFalseworkServer(current, file);
    if (current !== next) {
      await writeText(path, next);
      written.push(file.path);
    }
  }
  return written;
}

export async function removeMcpConfigs(root: string): Promise<string[]> {
  const removed: string[] = [];
  for (const file of Object.values(MCP_FILES)) {
    const path = join(root, file.path);
    const current = await readTextIfExists(path);
    if (current === null || servers(parse(current), file.key)[SERVER_NAME] === undefined) {
      continue;
    }
    const next = withoutFalseworkServer(current, file);
    if (next === null) {
      await rm(path);
    } else {
      await writeText(path, next);
    }
    removed.push(file.path);
  }
  return removed;
}

export async function missingMcpConfigs(root: string, targets: AgentTarget[]): Promise<string[]> {
  const missing: string[] = [];
  for (const target of targets) {
    const file = MCP_FILES[target];
    const current = await readTextIfExists(join(root, file.path));
    if (current === null || servers(parse(current), file.key)[SERVER_NAME] === undefined) {
      missing.push(file.path);
    }
  }
  return missing;
}
