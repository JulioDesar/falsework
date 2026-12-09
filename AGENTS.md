# AGENTS.md

Instructions for AI agents working on the Falsework CLI itself.

## Layout

| Path                    | Purpose                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `src/cli.ts`            | Argument parsing and command dispatch                                                |
| `src/commands/`         | One file per command                                                                 |
| `src/core/`             | Manifest, state, phases, chat confirmations, ADRs, templates, filesystem, UI         |
| `src/checks/`           | Invariant rules (`invariants.ts`, `code-rules.ts`) and phase exit criteria           |
| `src/presets/`          | Stack presets                                                                        |
| `templates/core/`       | Files written by `init`. Path segments starting with `dot-` become `.`               |
| `templates/presets/`    | Files written by `preset <name>`                                                     |
| `src/core/guard.ts`     | What agent hooks block: protected paths and commands                                 |
| `src/commands/hook.ts`  | Agent hook protocol (Claude Code format, stdin JSON, exit code 2)                    |
| `src/commands/slice.ts` | Slices on git worktrees                                                              |
| `src/commands/mcp.ts`   | MCP server; human steps use elicitation forms                                        |
| `test/`                 | Vitest tests; `lifecycle.test.ts` covers init → eject, `slice.test.ts` uses real git |

## Commands

- Install: `npm install`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Test: `npm test`
- Build: `npm run build`
- Format: `npm run format`

## Rules

This project follows the rules it enforces:

- English only. No comments that restate the code; comments only explain _why_. No commented-out code.
- Every behavior change ships with a test. Template changes are covered by `test/lifecycle.test.ts`.
- Runtime dependencies are `yaml`, `@modelcontextprotocol/sdk` and `zod`. The MCP SDK is loaded only by `falsework mcp`, so hooks stay fast. Adding another dependency requires a strong reason in the pull request.
- Keep functions small: ESLint enforces complexity 10, 60 lines per function, 300 lines per file.
- Templates are written for agents that know nothing about the project. Be explicit, short and imperative.
- A new rule needs both an instruction in the templates and an automated check. Instructions alone are not enough.

## Commits

Conventional Commits in English, enforced by `.githooks/commit-msg`: `feat(slices): copy local env files into new worktrees`. Never use `--no-verify`.

## Done means

`npm run typecheck && npm run lint && npm test` pass, and `README.md` reflects any user-visible change.
