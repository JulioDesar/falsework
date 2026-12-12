# Changelog

## Unreleased

- `slice start` now skips local environment files by default, including in existing projects. List Git-ignored development files under `slices.copyEnvFiles` in `project.yaml` to copy them into new worktrees.
- Configure agent hook failures with `hooks.failureMode` in `project.yaml` and run `falsework sync`. New projects fail closed on tool and stop checks. Existing projects without the setting fail open with a warning.

## 0.6.1

- Ready to publish: the package name is read from `package.json` everywhere (commands, hooks, MCP configs, CI template, guard), so renaming the package is a one-line change.
- On Windows, MCP configs for a published install run `cmd /c npx`, since `npx` is a `.cmd` file there.
- Release workflow on version tags with npm trusted publishing, prereleases on the `next` tag, and `RELEASING.md`.
- README: install with `@latest`, and update a project with `sync`.

## 0.6.0

- Removed comprehension gates. They interrupted the work to re-ask what had just been decided, and could block progress on a rejected answer. The `gate` command and MCP tool, the gate exit criteria and the eject graduation gate are gone.
- Moving to the next phase, merging a slice and ejecting still need the human's confirmation: a form when the AI tool shows forms, a `sim`/`não` in the chat otherwise, or the terminal.
- `eject` asks for confirmation in the terminal; `--yes` skips it.
- The pending confirmation file moved to `.falsework/.pending.json`. `sync` removes the leftover `.falsework/gates/` files from existing projects.

## 0.5.1

- Fix Antigravity hooks: `SessionStart`, `PreInvocation` and `Stop` take plain command objects; only `PreToolUse` uses `matcher` with nested `hooks`. Antigravity ignored the old format, so chat replies were never read. `check` and `doctor` flag the old format; `sync` rewrites it.
- Hooks record when they last ran (`.falsework/.activity.json`), and `doctor` shows it per AI tool and event.
- `.falsework/gates/.pending.json` and `.falsework/.activity.json` are local files: `init` and `sync` add them to `.gitignore`.

## 0.5.0

- Human steps in the chat. When a client cannot show MCP forms, or closes them on its own (Antigravity, the Claude Code VS Code extension), `gate`, `advance`, `slice_merge` and `eject` continue in the chat: the agent relays the question word for word, and Falsework reads the human's reply straight from the AI tool's hooks, never from the agent.
  - Gate answers are validated, retried with feedback, and saved like terminal answers. `cancelar` stops; a message starting with `?` asks the agent something first.
  - Confirmations accept a clear yes or no (`sim`, `não`, `yes`, `no`…) and expire after 15 minutes.
- Antigravity hooks (`.agents/hooks.json`): session briefing, blocking of protected files and human-only commands (`toolCall.args.CommandLine` / `Path`), human replies through `PreInvocation` (`lastUserInput`), and `Stop` continuation while rules fail. Installed by `sync`, checked by `check` and `doctor`, removed on eject.
- Claude Code gets a `UserPromptSubmit` hook for the same chat flow.

## 0.4.3

- The MCP server notices when Falsework is rebuilt or updated after it started. Instead of running old code from memory, it refuses the call and tells the agent to have the human restart the `falsework` MCP server.

## 0.4.2

- MCP tools accept `project`, the absolute path of the workspace root. Some clients (Antigravity) start MCP servers outside the workspace and do not report it, so the server now looks in `project`, its working directory and the client's roots, in that order. When it finds nothing, the error tells the agent to call again with `project` and lists where it looked.
- AGENTS.md and the session-start hook tell agents to pass `project` on every call.

## 0.4.1

- New `falsework doctor`: starts the MCP server exactly as the AI tools do, runs the handshake and lists the tools, and checks git and the commit hook, with a fix for each problem.
- `falsework sync` now refreshes what Falsework owns in existing projects: the Falsework section of `AGENTS.md` and the guides in `.falsework/phases/` and `.falsework/gates/`. Your own content is untouched.
- Terminal commands in guides and messages are now runnable as written: `npx --yes @falsework/cli@<version>` when installed from npm, `node "<path>/dist/cli.js"` for local builds. Before, agents could hang on an `npx` install prompt.
- Agent hooks recognize human-only commands written with a quoted local path.

## 0.4.0

- Work from the chat: `falsework mcp` starts an MCP server, registered by `init` and `sync` for each AI tool (`.mcp.json` for Claude Code, `.cursor/mcp.json`, `.vscode/mcp.json`, `.gemini/settings.json`, `.agents/mcp_config.json` for the new `antigravity` target).
  - Agent tools: `status`, `check`, `adr`, `slice_start`, `slice_list`, `slice_finish`.
  - Human tools show a form in the chat through MCP elicitation: `gate` (answers typed by the human, validated, retried with feedback), `advance` and `slice_merge` (human confirms), `eject` (final gate).
  - Clients without form support get the terminal command instead; nothing runs without the human.
- Hooks and AGENTS.md point agents to the tools. MCP configuration files are protected from agent edits and removed on eject.
- The `agent-files` rule also checks that the MCP server is registered.
- Hooks and the MCP server use the local build when Falsework is not installed from npm.
- New runtime dependencies: `@modelcontextprotocol/sdk` and `zod`, loaded only by `falsework mcp`.

## 0.3.0

- Agent hooks: `init` and `sync` install hooks in `.claude/settings.json` (also read by Cursor and Grok Build).
  - Session start: the agent receives the current phase, its guide, open exit criteria and rule violations.
  - Before each tool call: edits to `.falsework/state.json`, gates, phase guides, `.githooks`, agent settings and Falsework workflows are blocked; so are `--no-verify`, changes to `core.hooksPath`, `disableAllHooks`, source code before Foundation, and human-only commands (`advance`, `gate`, `eject`, `slice finish --merge`).
  - Stop: the agent cannot finish while `falsework check` fails (once per stop, to avoid loops).
  - Hooks fail open on errors and are removed on eject. The `agent-files` rule fails if they are deleted.
- Slices with git worktrees: `slice start <name>` creates `../<project>-slices/<name>` on branch `slice/<name>` with a spec in `docs/slices/<name>.md` and copies local `.env` files; `slice list`; `slice finish <name>` verifies the slice (clean, committed, spec complete, rules, commands) and `--merge` merges it and removes the worktree.
- Delivery and Release exit criteria require no open slices.

## 0.2.0

- Commit message rules: a `commit-msg` git hook generated from `project.yaml` → `conventions.commits` enforces Conventional Commits in English (types, optional scopes, lowercase subject, no final period, header length, blank line before the body).
- New `commits` CI workflow checks every commit of a pull request with the same hook.
- New `commit-hook` rule in `falsework check` fails when the hook drifts from `project.yaml`; `falsework sync` regenerates it.
- `.gitattributes` keeps hooks with LF line endings on Windows.
- TypeScript preset adds a `prepare` script that activates the hook on install.
- `AGENTS.md` forbids `--no-verify` and disabling checks.

## 0.1.0

- First release: `init`, `status`, `check`, `gate`, `advance`, `adr`, `preset typescript`, `sync`, `eject`.
- Profiles: prototype, production, regulated.
- Rules: manifest, early source, dependencies via ADR, env safety, agent files, comments, ASCII identifiers.
