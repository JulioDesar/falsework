#!/usr/bin/env node
import { parseArgs } from "node:util";
import { adr } from "./commands/adr.js";
import { advance } from "./commands/advance.js";
import { check } from "./commands/check.js";
import { doctor } from "./commands/doctor.js";
import { eject } from "./commands/eject.js";
import { hook } from "./commands/hook.js";
import { init } from "./commands/init.js";
import { preset } from "./commands/preset.js";
import { slice } from "./commands/slice.js";
import { status } from "./commands/status.js";
import { sync } from "./commands/sync.js";
import { FalseworkError } from "./core/errors.js";
import { createTerminalPrompter, type Prompter } from "./core/prompt.js";
import { print, printError } from "./core/ui.js";
import { VERSION } from "./core/version.js";

const HELP = `falsework ${VERSION}
Temporary structure that keeps humans and AI agents on track while a project is built.

Usage: falsework <command> [options]

Commands
  init                 Set up Falsework in the current folder
  status               Show the current phase, rule violations and exit criteria
  check                Verify the rules for the current phase (use in CI)
  doctor               Check that git, the commit hook and the MCP server work
  advance              Move to the next phase when its exit criteria are met
  adr <title>          Create a new architecture decision record
  preset <name>        Apply a stack preset (available: typescript)
  slice start <name>   Open a git worktree and branch for one slice of work
  slice list           Show open slices
  slice finish <name>  Verify a slice; with --merge, merge it and remove the worktree
  sync                 Regenerate agent files, agent hooks and the commit hook
  hook <event>         Entry point for agent hooks (session-start, pre-tool-use, stop)
  mcp                  Start the MCP server that AI tools use from the chat
  eject                Remove the falsework after the last phase (human confirms)

Options
  -C, --cwd <dir>      Run in another directory
  --name <name>        init: project name
  --description <text> init: one-line description
  --profile <profile>  init: prototype | production | regulated
  --agents <list>      init, sync: claude,cursor,copilot,gemini
  -y, --yes            init: accept defaults; eject: skip the confirmation
  --json               check: machine-readable output
  --exit               check: also show the exit criteria of the current phase
  --fail-closed        hook: block tool use or stopping if the check cannot run
  --no-run             advance, slice finish: do not run the project's commands
  --merge              slice finish: merge the slice after it passes (human only)
  --deps <list>        adr: dependencies introduced by the decision
  --force              preset: apply before foundation; eject: skip remaining phases
  -h, --help           Show this help
  -v, --version        Show the version
`;

function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      cwd: { type: "string", short: "C", default: "." },
      name: { type: "string" },
      description: { type: "string" },
      profile: { type: "string" },
      agents: { type: "string" },
      yes: { type: "boolean", short: "y", default: false },
      json: { type: "boolean", default: false },
      exit: { type: "boolean", default: false },
      "fail-closed": { type: "boolean", default: false },
      "no-run": { type: "boolean", default: false },
      deps: { type: "string" },
      force: { type: "boolean", default: false },
      merge: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
}

type Parsed = ReturnType<typeof parse>;

async function withPrompter<T>(action: (prompter: Prompter) => Promise<T>): Promise<T> {
  const prompter = createTerminalPrompter();
  try {
    return await action(prompter);
  } finally {
    prompter.close();
  }
}

function terminalConfirmation(prompter: Prompter): (message: string) => Promise<boolean> {
  return async (message) => {
    if (!prompter.interactive) {
      throw new FalseworkError("Confirmation needed. Run it in an interactive terminal, or add --yes.");
    }
    return /^(y|yes|s|sim)$/i.test((await prompter.ask(`${message} (yes/no)`)).trim());
  };
}

type Handler = (parsed: Parsed) => Promise<number>;

function done(action: (parsed: Parsed) => Promise<void>): Handler {
  return async (parsed) => {
    await action(parsed);
    return 0;
  };
}

const COMMANDS: Record<string, Handler> = {
  init: done(({ values }) =>
    withPrompter((prompter) =>
      init(
        {
          directory: values.cwd,
          name: values.name,
          description: values.description,
          profile: values.profile,
          agents: values.agents,
          yes: values.yes,
        },
        prompter,
      ),
    ),
  ),
  status: done(({ values }) => status(values.cwd)),
  doctor: ({ values }) => doctor(values.cwd),
  check: ({ values }) => check({ directory: values.cwd, json: values.json, exit: values.exit }),
  advance: ({ values }) => advance({ directory: values.cwd, runCommands: !values["no-run"] }),
  adr: done(({ values, positionals }) => adr(values.cwd, positionals.slice(1).join(" ") || undefined, values.deps)),
  preset: done(({ values, positionals }) => preset(values.cwd, positionals[1], values.force)),
  slice: ({ values, positionals }) =>
    slice({
      directory: values.cwd,
      action: positionals[1],
      name: positionals.slice(2).join(" ") || undefined,
      merge: values.merge,
      runCommands: !values["no-run"],
    }),
  hook: ({ values, positionals }) =>
    hook(positionals[1], values.cwd, positionals[2], values["fail-closed"] ? "closed" : "open"),
  mcp: async ({ values }) => {
    const { serveMcp } = await import("./commands/mcp.js");
    await serveMcp(values.cwd);
    return 0;
  },
  sync: done(({ values }) => sync(values.cwd, values.agents)),
  eject: ({ values }) =>
    withPrompter((prompter) =>
      eject({
        directory: values.cwd,
        force: values.force,
        confirm: values.yes ? undefined : terminalConfirmation(prompter),
      }),
    ),
};

async function dispatch(parsed: Parsed): Promise<number> {
  const command = parsed.positionals[0] ?? "";
  const handler = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  if (handler === undefined) {
    throw new FalseworkError(`Unknown command: ${command}. Run \`falsework --help\`.`);
  }
  return handler(parsed);
}

async function main(argv: string[]): Promise<number> {
  const parsed = parse(argv);
  if (parsed.values.version) {
    print(VERSION);
    return 0;
  }
  if (parsed.values.help || parsed.positionals.length === 0) {
    print(HELP);
    return 0;
  }
  return dispatch(parsed);
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (error instanceof FalseworkError) {
      printError(error.message);
      process.exitCode = error.exitCode;
      return;
    }
    if (error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS")) {
      printError(`${error.message}. Run \`falsework --help\`.`);
      process.exitCode = 2;
      return;
    }
    throw error;
  },
);
