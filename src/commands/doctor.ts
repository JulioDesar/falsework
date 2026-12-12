import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { result, skipped, type CheckResult } from "../checks/result.js";
import { CLI, loadContext, type ProjectContext } from "../core/context.js";
import { readTextIfExists } from "../core/fs.js";
import { git, isGitRepository } from "../core/git.js";
import { readActivity } from "../core/activity.js";
import { antigravityHooksInstalled } from "../core/antigravity-hooks.js";
import { MCP_FILES, missingMcpConfigs } from "../core/mcp-config.js";
import type { AgentTarget } from "../core/state.js";
import { heading, print, style } from "../core/ui.js";
import { printResults } from "./report.js";

const HANDSHAKE_TIMEOUT_MS = 90_000;

interface Launch {
  command: string;
  args: string[];
}

function quote(argument: string): string {
  return /[\s"]/.test(argument) ? `"${argument.replace(/"/g, '\\"')}"` : argument;
}

export function mcpHandshake(launch: Launch, cwd: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    const child = spawn(launch.command, windows ? launch.args.map(quote) : launch.args, {
      cwd,
      shell: windows,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let errors = "";
    const timer = setTimeout(
      () => finish(new Error("No answer from the MCP server within 90 seconds.")),
      HANDSHAKE_TIMEOUT_MS,
    );
    const finish = (error: Error | null, tools: string[] = []) => {
      clearTimeout(timer);
      child.kill();
      if (error === null) {
        resolve(tools);
      } else {
        reject(error);
      }
    };
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
    child.stderr.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    child.on("error", (error) => finish(error));
    child.on("exit", (code) => finish(new Error(`The MCP server exited with code ${code ?? "?"}.\n${errors.trim()}`)));
    createInterface({ input: child.stdout }).on("line", (line) => {
      let message: { id?: number; result?: { tools?: { name: string }[] } };
      try {
        message = JSON.parse(line) as typeof message;
      } catch {
        finish(new Error(`The MCP server printed something that is not protocol output: ${line.slice(0, 120)}`));
        return;
      }
      if (message.id === 1) {
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      } else if (message.id === 2) {
        finish(
          null,
          (message.result?.tools ?? []).map((tool) => tool.name),
        );
      }
    });
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: { elicitation: {} },
        clientInfo: { name: "falsework-doctor", version: "1.0.0" },
      },
    });
  });
}

async function configuredLaunch(root: string, target: AgentTarget): Promise<Launch | null> {
  const file = MCP_FILES[target];
  const text = await readTextIfExists(join(root, file.path));
  if (text === null) {
    return null;
  }
  const servers = (JSON.parse(text) as Record<string, Record<string, Launch | undefined> | undefined>)[file.key];
  return servers?.falsework ?? null;
}

async function checkMcpServer(context: ProjectContext): Promise<CheckResult> {
  const title = "The MCP server starts and lists its tools";
  const target = context.state.agentTargets[0];
  const launch = target === undefined ? null : await configuredLaunch(context.root, target);
  if (launch === null) {
    return result("mcp", title, ["No Falsework MCP server is registered. Run `falsework sync`."]);
  }
  try {
    const tools = await mcpHandshake(launch, context.root);
    return { id: "mcp", title, status: "pass", details: [`${tools.length} tools: ${tools.join(", ")}`] };
  } catch (error) {
    return result("mcp", title, [
      `Command: ${[launch.command, ...launch.args].join(" ")}`,
      ...(error as Error).message.split("\n").slice(0, 8),
      "If the error mentions a missing package, run `npm install` and `npm run build` in the Falsework folder.",
    ]);
  }
}

async function checkMcpFiles(context: ProjectContext): Promise<CheckResult> {
  const missing = await missingMcpConfigs(context.root, context.state.agentTargets);
  return result(
    "mcp-files",
    `MCP server registered for: ${context.state.agentTargets.join(", ")}`,
    missing.map((file) => `${file} is missing the falsework entry. Run \`falsework sync\`.`),
  );
}

function checkGit(context: ProjectContext): CheckResult[] {
  if (!isGitRepository(context.root)) {
    return [
      result("git", "The project is a git repository", [
        "Run `git init`, commit, then `falsework sync`. Slices and the commit hook need git.",
      ]),
    ];
  }
  const hooksPath = git(context.root, ["config", "--get", "core.hooksPath"]).stdout;
  return [
    result("git", "The project is a git repository", []),
    result(
      "commit-hook-active",
      "The commit message hook is active",
      hooksPath === ".githooks" ? [] : ["Run `falsework sync` to set core.hooksPath to .githooks."],
    ),
  ];
}

async function checkAntigravityHooks(context: ProjectContext): Promise<CheckResult> {
  const title = "Antigravity hooks (blocking and chat replies)";
  if (!context.state.agentTargets.includes("antigravity")) {
    return skipped("antigravity-hooks", title, "Antigravity is not a target.");
  }
  return result(
    "antigravity-hooks",
    title,
    (await antigravityHooksInstalled(context.root, context.manifest.hooks.failureMode))
      ? []
      : ["Run `falsework sync` to install or update .agents/hooks.json."],
  );
}

function since(iso: string | undefined, now: Date): string {
  if (iso === undefined) {
    return "never";
  }
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  return minutes < 1 ? "just now" : `${minutes} min ago`;
}

async function hookActivity(context: ProjectContext): Promise<CheckResult> {
  const activity = await readActivity(context.root);
  const now = new Date();
  const lines: string[] = [];
  if (context.state.agentTargets.includes("antigravity")) {
    lines.push(
      ...["session-start", "pre-tool-use", "pre-invocation", "stop"].map(
        (event) => `antigravity ${event}: ${since(activity[`antigravity ${event}`], now)}`,
      ),
    );
  }
  if (context.state.agentTargets.includes("claude")) {
    lines.push(
      ...["session-start", "pre-tool-use", "user-prompt-submit", "stop"].map(
        (event) => `claude ${event}: ${since(activity[`claude ${event}`], now)}`,
      ),
    );
  }
  lines.push('"never" after using that AI tool here means it is not running Falsework\'s hooks: restart it.');
  return { id: "hook-activity", title: "Last time each agent hook ran", status: "skip", details: lines };
}

export async function doctor(directory: string): Promise<number> {
  const context = await loadContext(directory);
  print(style.dim("Starting the MCP server the way your AI tools do..."));
  const results = [
    ...checkGit(context),
    await checkMcpFiles(context),
    await checkMcpServer(context),
    await checkAntigravityHooks(context),
    await hookActivity(context),
  ];
  heading(`Falsework doctor · ${context.manifest.name}`);
  printResults(results, true);
  const failed = results.some((entry) => entry.status === "fail");
  heading(failed ? "Fix the items marked ✗, then run doctor again." : "Everything Falsework needs is working.");
  if (!failed) {
    print("  If your AI tool still does not show the falsework tools, restart it or reload its MCP servers,");
    print("  approve the project's falsework server, and open a new conversation.");
  }
  print(style.dim(`  Command used for terminal steps: ${CLI}`));
  return failed ? 1 : 0;
}
