# Phase 6: Release

**Goal:** the system can be deployed, observed and recovered by someone who did not build it.

## Agent instructions

1. Set up the deploy pipeline for the hosting chosen in `project.yaml`. Deploys must be repeatable from CI, not from a laptop.
2. Make failures visible: structured logs, error tracking, a health check, and at least one alert.
3. Document everything in `docs/runbook.md`. Write it for a person woken up at 3 a.m.
4. Rehearse a rollback and a backup restore, and record the result in the runbook.
5. Work through `.falsework/checklists/release.md`.

## Exit criteria

- `docs/runbook.md` has no `<!-- fill` markers.
- Every item in `.falsework/checklists/release.md` is ticked.
- The `lint`, `typecheck`, `test` and `build` commands pass.
- The human answered the Release gate.

After this phase the project is complete. When the human wants, call the `eject` tool: they answer a final gate and the falsework is removed.
