# AGENTS.md

Instructions for AI coding agents working on **{{name}}**. Humans should read it too.

## Sources of truth

| What                                          | Where                  |
| --------------------------------------------- | ---------------------- |
| Product scope, users, data, non-goals         | `docs/product.md`      |
| Stack, versions, commands, paths, layer rules | `project.yaml`         |
| Components and data flow                      | `docs/architecture.md` |
| Domain vocabulary                             | `docs/glossary.md`     |
| Coding conventions                            | `docs/conventions.md`  |
| Decisions and their reasons                   | `docs/decisions/`      |
| Current work and next steps                   | `docs/worklog.md`      |
| Deploy, rollback, incidents                   | `docs/runbook.md`      |

Read only what the task needs. If two sources disagree, stop and ask. Do not pick one silently.

## Ground rules

1. **Never guess.** If something is not in the sources above, ask the human.
2. **Use the commands in `project.yaml` exactly.** Do not invent scripts or flags.
3. **Verify before you use.** Before importing a library, confirm it is declared in the dependency manifest and lockfile. Before calling an internal function, open its file and read the signature.
4. **No dependency without a decision.** A new dependency needs an accepted ADR in `docs/decisions/` that lists it under `dependencies`. Propose the ADR first.
5. **Respect the layers.** `project.yaml` → `architecture.forbidden` lists imports that must never happen.
6. **One concept, one name.** Use the vocabulary in `docs/glossary.md`. Add new terms there before using them in code.
7. **Never bypass checks.** No `--no-verify`, no disabling lint rules or tests to make something pass. If a check is wrong, say so and propose an ADR.
8. **Stay in scope.** Change only what the task needs. No drive-by refactors, no speculative abstractions.

## Code standards

- **English only:** code, identifiers, file names, commit messages, technical docs.
- **No comments that restate the code.** Rename instead. A comment is allowed only to explain _why_: a non-obvious constraint, a workaround (with a link), a legal or regulatory requirement.
- **No commented-out code.** Version control remembers it.
- **No bare TODOs.** Use `TODO(#123)` or `TODO(PROJ-123)`.
- **Small files.** Stay under `conventions.maxFileLines` in `project.yaml`.
- **Every behavior change ships with a test.**
- **Commits follow Conventional Commits, in English:** `type(scope): subject`, lowercase, imperative, no final period, at most 72 characters. Allowed types and scopes are in `project.yaml` → `conventions.commits`. One logical change per commit.

Full details: `docs/conventions.md`.

## Definition of done

A task is done only when:

- the `lint`, `typecheck` and `test` commands in `project.yaml` pass;
- every doc affected by the change is updated;
- `docs/worklog.md` records what changed and what comes next.

Never report a task as done while a check fails. Report the failure instead.

## Session protocol

- **Start:** read `docs/worklog.md`.
- **End:** update `docs/worklog.md` (Done, In progress, Next, Open questions).

<!-- falsework:begin -->

## Falsework (temporary)

This project is being built in phases under [Falsework](https://www.npmjs.com/package/@falsework/cli). This section is removed on eject.

- Falsework is available to you as MCP tools (server `falsework`). On every call, pass `project` with the absolute path of this repository's root (the folder that contains `.falsework`). If the tools are not available, use the same commands through `{{cli}}`.
- At session start, call `status` and read `.falsework/phases/<current-phase>.md`.
- Work only on what the current phase allows. Source files before the `foundation` phase fail CI.
- Call `check` before reporting a task as done.
- Some steps belong to the human. Their tools show the human a form in the chat, and only the human can fill it:
  - `gate`: comprehension questions, answered by the human in their own words. **Never answer, draft, suggest or hint at gate answers**, before or after calling the tool.
  - `advance`: moves to the next phase after the human confirms.
  - `slice_merge`: merges a slice after the human confirms.
  - `eject`: removes the falsework after the final gate.
  Call them when the human asks for that step, or offer to when the exit criteria are met.
  When a form cannot be shown, the tool moves the step into the chat: it tells you which question to ask. Ask it word for word and add nothing. Falsework reads the human's reply directly and tells you what to ask next. If a tool gives you a terminal command instead, pass it to the human.
- Never edit `.falsework/state.json`, `.falsework/gates/`, the phase guides, or the hook and MCP configuration files.
- Checklists in `.falsework/checklists/` are ticked only when the item is verifiably true. Mark an item `- [~] n/a: <reason>` only with the human's agreement.
- Agent hooks enforce these rules: protected edits and human-only commands are blocked, and you cannot finish a task while `check` fails. If a hook blocks you, follow its message; never try to work around it.
- During Delivery, work happens in slices: one git worktree and branch per slice (`slice/<name>`), with a spec in `docs/slices/<name>.md`. Stay inside your slice. Only the human merges, through `slice_merge`.
<!-- falsework:end -->
