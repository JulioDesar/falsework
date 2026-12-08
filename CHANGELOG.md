# Changelog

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
