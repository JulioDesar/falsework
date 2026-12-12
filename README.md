# Falsework

> **falsework** _(n.)_: the temporary structure that holds an arch or a bridge in place while it is built, removed once the structure stands on its own.

Falsework is a CLI that puts that temporary structure around software projects built with AI agents. It keeps **the human** from accepting changes they don't understand, and keeps **the agent** from guessing, drifting and hallucinating. When the project stands on its own, you eject it. The documentation, conventions and quality checks stay.

```bash
npx @falsework/cli init
```

## Why

AI agents write code fast. They also invent APIs, add dependencies nobody chose, ignore the architecture between sessions, comment every line, and report "done" while tests fail. People building with them often can't say which language or database their own project uses.

Falsework fixes both sides:

| For the agent                                                                                 | For the human                                                      |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| One machine-readable source of truth (`project.yaml`): stack, versions, commands, layer rules | Decisions are presented as options and recorded as ADRs            |
| A short `AGENTS.md` that indexes the docs instead of dumping everything                       | Phase changes, merges and eject happen only with your confirmation |
| A worklog for handoff between sessions                                                        | A phase-by-phase path from idea to production                      |
| Rules enforced by tools and CI, not only by instructions                                      | Checklists for security, delivery and release                      |

**Principle: instructions explain, tools enforce.** Agents forget instructions in long sessions and humans click "accept" without reading. A red CI job doesn't depend on either.

## How it works

A project moves through phases. Each phase has a guide for the agent (`.falsework/phases/*.md`) and exit criteria checked by the CLI. Moving to the next phase takes the human's confirmation.

| Phase            | What happens                                                               | Exit criteria                                                          |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Discovery**    | Problem, users, data, non-goals. No technology talk.                       | `docs/product.md` complete                                             |
| **Architecture** | Stack and structure chosen from options, each decision recorded as an ADR. | Architecture doc, glossary, `project.yaml` stack decided, accepted ADR |
| **Foundation**   | Tooling, CI, tests, config. No features.                                   | Commands defined and **actually passing**, CI, `.env.example`          |
| **Hardening**    | Auth, authorization, validation, secrets, data safety.                     | Security checklist (+ compliance if regulated)                         |
| **Delivery**     | Features in small, tested, explained slices.                               | Delivery checklist, commands passing                                   |
| **Release**      | Deploy, rollback, monitoring, backups.                                     | Runbook, release checklist, commands passing                           |
| **Eject**        | The human confirms, then the falsework is removed.                         |                                                                        |

### Profiles

- `prototype`: Discovery → Architecture → Foundation → Delivery.
- `production`: every phase.
- `regulated`: every phase plus a compliance checklist (LGPD, GDPR, HIPAA, PCI).

## Work from the chat

You don't need to switch between the terminal and your AI tool. `init` registers a Falsework MCP server in each tool you use, so the agent calls Falsework directly:

| Tool                                        | Who                | What happens                                                                          |
| ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------- |
| `status`, `check`                           | agent              | Phase, open criteria, rule violations                                                 |
| `adr`                                       | agent              | New decision record                                                                   |
| `slice_start`, `slice_list`, `slice_finish` | agent              | Worktree slices                                                                       |
| `advance`                                   | **human confirms** | Checks every exit criterion and runs the project's commands, then asks you to confirm |
| `slice_merge`                               | **human confirms** | Verifies the slice and merges only after you confirm                                  |
| `eject`                                     | **human confirms** | After the last phase, removes the falsework once you confirm                          |

Confirmations use [MCP elicitation](https://modelcontextprotocol.io/specification/latest/client/elicitation): the server asks the client to show a confirmation form to the person, and the answer goes from the person to the server without passing through the model. A client that can't show forms gets the terminal command instead, so nothing human-only ever runs on the agent's word alone.

| AI tool           | Config written by `init` / `sync` | Target        |
| ----------------- | --------------------------------- | ------------- |
| Claude Code       | `.mcp.json`                       | `claude`      |
| Cursor            | `.cursor/mcp.json`                | `cursor`      |
| VS Code / Copilot | `.vscode/mcp.json`                | `copilot`     |
| Gemini CLI        | `.gemini/settings.json`           | `gemini`      |
| Antigravity       | `.agents/mcp_config.json`         | `antigravity` |

Each tool asks you to approve a project MCP server the first time. Approve `falsework`.

### When the AI tool can't show forms

Some clients declare form support but close forms on their own (Antigravity, the Claude Code VS Code extension), and some have none. Then the confirmation happens in the chat:

1. The tool tells the agent which question to ask, word for word.
2. You reply `sim` or `não` in the chat, as usual.
3. A Falsework hook reads your message directly from the AI tool (`lastUserInput` in Antigravity, the submitted prompt in Claude Code) and records the confirmation. The agent relays the question; it cannot confirm for you.

If the agent doesn't see the tools, run `falsework doctor`. It starts the server the way your AI tool does and tells you what is wrong. When doctor passes, restart the AI tool or reload its MCP servers and open a new conversation.

## Agent hooks

Rules in CI catch problems after the fact. Agent hooks stop them while the agent works. `init` and `sync` register Falsework in `.claude/settings.json`, which Claude Code reads and Cursor and Grok Build import:

| Moment             | What Falsework does                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session start      | Tells the agent the current phase, its guide, open exit criteria, rule violations, and its slice                                                      |
| Before a file edit | Blocks protected files (state, pending confirmations, phase guides, git hooks, agent settings, Falsework workflows) and source code before Foundation |
| Before a command   | Blocks `--no-verify`, `git commit -n`, changing `core.hooksPath`, `disableAllHooks`, shell writes to protected files, and human-only commands         |
| Before finishing   | Refuses to let the agent stop while `falsework check` fails, and tells it what to fix                                                                 |

Falsework tells the agent why it blocked an action. Both failure modes enforce the same rules when checks run successfully. `eject` removes the agent hooks.

### When a hook cannot run its checks

Set the policy in `project.yaml` and run `falsework sync` after changing it.

```yaml
hooks:
  failureMode: closed
```

- **`closed` (fail closed)** is the default in new project templates. If Falsework cannot read the project, parse hook input or complete a check, it blocks the tool call or asks the agent to continue once. A repeated stop can finish to avoid a loop.
- **`open` (fail open)** lets the action proceed and writes a warning to stderr. Existing projects without a `hooks` section keep this behavior.

The policy applies to `PreToolUse` and `Stop` in both Claude Code and Antigravity hook formats. Session briefings and chat replies always fail open. If a check fails to run, run `falsework check` in a terminal to diagnose the project.

`sync` writes `--fail-closed` into the blocking hook commands so the policy survives a broken `project.yaml`. `falsework check` flags outdated commands. The policy only applies once the Falsework process starts. The AI tool controls launch failures and timeouts.

## Slices: one git worktree per piece of work

A git worktree is a second folder of the same repository, checked out on another branch. Falsework uses one per slice of work, so the agent changes a separate copy and your main folder stays untouched until you review and merge. Several agents can work on different slices at once.

```bash
npx @falsework/cli slice start pdf-export     # ../my-app-slices/pdf-export on branch slice/pdf-export
# open your agent in that folder; it fills docs/slices/pdf-export.md, then builds and commits
npx @falsework/cli slice list
npx @falsework/cli slice finish pdf-export     # verifies: committed, spec complete, rules and commands pass
npx @falsework/cli slice finish pdf-export --merge   # human: merge, remove worktree and branch
```

Install dependencies in the worktree before running the project. Delivery cannot end while a slice is open.

### Local environment files

By default, `slice start` and the MCP tool `slice_start` copy no local environment files. This also applies to existing projects without `slices.copyEnvFiles`. To opt in, list the development files you want in each new worktree in `project.yaml`.

```yaml
slices:
  copyEnvFiles:
    - .env.development
    - .env.test.local
```

Use exact names in the project root. Choose `.env` or `.env` followed by dot-separated suffixes containing letters, digits, underscores or hyphens. Paths, wildcards and `.env.example` are invalid. Git checks out tracked files such as `.env.example` itself.

Falsework copies a listed file only if it is a regular file and Git ignores it in both worktrees. It skips missing files, symbolic links and existing destinations. Each selected file is copied in full, so keep production credentials out of these files. Set `copyEnvFiles: []` to disable copying for future slices.

## Rules enforced in CI

`falsework check` runs in CI (`.github/workflows/falsework.yml`) and fails the build when:

| Rule           | What it catches                                                                              |
| -------------- | -------------------------------------------------------------------------------------------- |
| `manifest`     | Invalid `project.yaml`, or `TBD` values left after the phase that decides them               |
| `early-source` | Source code written before the Foundation phase                                              |
| `dependencies` | A dependency in `package.json`, `requirements.txt` or `go.mod` not listed in an accepted ADR |
| `env`          | `.env` not ignored, or committed to git                                                      |
| `agent-files`  | Missing agent instructions or MCP entries, missing hooks or a stale hook failure mode        |
| `comments`     | Commented-out code, `TODO` without an issue reference, comment density above the limit       |
| `english`      | Non-ASCII identifiers or file names (strings and comments are fine)                          |

Comment and identifier checks work across TypeScript, JavaScript, Python, Go, Java, Kotlin, Rust, C#, PHP, Ruby, Swift and more.

### Commit messages

`init` installs a `commit-msg` git hook (`.githooks/commit-msg`, plain POSIX shell, no dependencies) and a `commits` CI workflow that runs the same hook on every commit of a pull request. Both stay after eject.

```
feat(invoices): add overdue reminder email     ✓
fix: handle empty carts                        ✓
feat(api)!: remove v1 endpoints                ✓
adiciona exportação de faturas                 ✗ no type, not English
feat: Add export.                              ✗ uppercase subject, final period
```

Types, scopes and header length come from `project.yaml`:

```yaml
conventions:
  commits:
    types: [feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert]
    scopes: [] # empty means any scope; list them to restrict
    maxHeaderLength: 72
```

Change them and run `falsework sync`. Headers must be ASCII when `conventions.language` is `en`. Merge, revert and `fixup!` commits pass through.

Presets add the stack's own tooling on top. The TypeScript preset adds ESLint (SonarJS `no-commented-code`, ASCII-only `id-match`, file size and complexity limits), strict TypeScript, Prettier, Vitest, dependency-cruiser for layer rules (generated from `project.yaml`), cspell, and a CI workflow. All of it stays after eject.

## Quick start

Requires Node.js 22.12 or later.

```bash
mkdir my-app && cd my-app && git init
npx @falsework/cli@latest init
```

Then open your agent in the folder and say:

> Read AGENTS.md and start the current phase.

Check progress at any time:

```bash
npx @falsework/cli@latest status
```

## Updating a project

A project pins the Falsework version in its hooks, MCP configs and CI, so it never changes under you. To move a project to the newest version:

```bash
npx @falsework/cli@latest sync
```

`sync` rewrites the pinned version, refreshes the Falsework section of `AGENTS.md` and the phase guides, and leaves your own content alone. Restart your AI tool afterwards so it starts the new MCP server.

Testers who want unreleased changes can use the `next` tag: `npx @falsework/cli@next sync`.

## Commands

| Command                      | Who runs it    | What it does                                                                                   |
| ---------------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `init`                       | human          | Creates `AGENTS.md`, `project.yaml`, `docs/`, `.falsework/`, CI                                |
| `status`                     | anyone         | Current phase, rule violations, exit criteria                                                  |
| `check [--json] [--exit]`    | agent, CI      | Verifies the rules; exits 1 on violation                                                       |
| `adr "<title>" [--deps a,b]` | agent          | Creates a numbered decision record                                                             |
| `preset <name>`              | agent          | Applies stack tooling (`typescript`) during Foundation                                         |
| `sync [--agents list]`       | anyone         | Writes `CLAUDE.md`, `GEMINI.md`, `.cursor/rules`, Copilot instructions pointing to `AGENTS.md` |
| `advance [--no-run]`         | **human only** | Runs the project's commands and moves to the next phase                                        |
| `eject [--force] [--yes]`    | **human only** | After the last phase, asks for confirmation and removes the falsework                          |

## What a project looks like

```
.
├── AGENTS.md              # entry point for every agent; Falsework section removed on eject
├── CLAUDE.md, GEMINI.md…  # thin pointers to AGENTS.md
├── .claude/settings.json  # agent hooks (removed on eject)
├── project.yaml           # stack, versions, commands, paths, layer rules, conventions
├── docs/
│   ├── product.md         # problem, users, data, non-goals
│   ├── architecture.md    # components, request flow, layers
│   ├── glossary.md        # one concept, one name
│   ├── conventions.md     # English-only, why-only comments, naming, errors, tests
│   ├── worklog.md         # session handoff
│   ├── runbook.md         # deploy, rollback, incidents
│   ├── slices/            # one spec per slice of work
│   └── decisions/         # ADRs; every dependency must be listed in one
├── .falsework/            # removed on eject: state, phase guides, checklists
├── .githooks/commit-msg   # Conventional Commits, generated from project.yaml
└── .github/workflows/     # falsework.yml (removed on eject), secrets.yml, commits.yml, ci.yml (preset)
```

## Existing projects

Run `init` in a project that already has code and it is marked **adopted**: the early-source rule is relaxed, and the Discovery and Architecture guides tell the agent to document what exists, record inherited decisions as ADRs and list the risks it finds.

## Limits

Falsework is a guardrail, not DRM. Agent hooks block the obvious ways to edit `.falsework/state.json` or skip checks, but an agent with a shell can still find a creative path (a script that writes the file indirectly, for example). Those changes show up in the git history. Treat a commit that touches `.falsework/` without a human as a red flag in review.

Hooks run through `npx`, which adds a fraction of a second per tool call after the first download. In Node projects, adding `@falsework/cli` as a dev dependency makes it faster.

Blocking hooks are installed in the Claude Code format (`.claude/settings.json`), which Claude Code reads and Cursor and Grok Build import, and in Antigravity's format (`.agents/hooks.json`).

On native Windows, some AI tools need `npx` wrapped as `cmd /c npx` in MCP configs. When you run Falsework from a local build, the configs call `node` directly and this doesn't apply.

## Roadmap

- Presets for Python, Go and Java
- `pyproject.toml`, `Cargo.toml`, `pom.xml` dependency readers
- `falsework upgrade` to update rules and guides in existing projects
- Single-binary distribution for non-Node environments

## Development

```bash
npm install   # also activates the commit hook
npm run typecheck && npm run lint && npm test
npm run build && node dist/cli.js --help
```

## License

MIT
