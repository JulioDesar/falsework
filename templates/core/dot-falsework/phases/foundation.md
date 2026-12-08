# Phase 3: Foundation

**Goal:** a repository that is empty of features but complete in tooling: it builds, lints, type-checks, tests and runs CI.

## Agent instructions

1. If a preset exists for the chosen stack, apply it: `npx @falsework/cli preset <name>` (for example `typescript`). Otherwise set up the equivalent tooling by hand, recording each tool in an ADR.
2. The tooling must cover: formatter, linter (including no commented-out code and ASCII-only identifiers where the linter supports it), type checking when the language has it, test runner, architecture boundary checks, secret scanning in CI.
3. Fill every `commands` entry in `project.yaml` with the exact command. Use `n/a` only when the step does not exist for this stack.
4. Configuration: load environment variables in one place, validate them at startup, and document each one in `.env.example`.
5. Create the folder structure for the layers in `project.yaml`, plus one trivial passing test that proves the test runner works.
6. Install dependencies and run every command until all pass.

## Note

From this phase on, the human can isolate work in slices (`npx @falsework/cli slice start <name>`), each in its own git worktree. See `.falsework/phases/delivery.md`.

## Do not

- Do not implement features. A health check endpoint or an empty entry point is fine.
- Do not add a dependency that is not listed in an accepted ADR.

## Exit criteria

- No `TBD` left in `project.yaml` → `commands`.
- The `lint`, `typecheck`, `test` and `build` commands pass (checked by `advance`).
- A CI workflow besides `falsework.yml` exists.
- `.env.example` exists.
- The human answered the Foundation gate.
