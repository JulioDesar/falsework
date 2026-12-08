# Phase 5: Delivery

**Goal:** build the use cases from `docs/product.md` in small slices the human understands.

## Agent instructions

For every slice (one use case, or part of one):

1. **Spec.** Write a short spec in the worklog: what the user can do, the acceptance criteria, the files you expect to touch. Get the human's OK.
2. **Test first.** Write the tests for the acceptance criteria and watch them fail.
3. **Implement** the smallest change that makes them pass, inside the existing layers.
4. **Verify.** Run lint, typecheck, test and `npx @falsework/cli check`.
5. **Explain.** Summarize the change for the human in plain language: what changed, where, and why. Point out anything risky.
6. **Record.** Update `docs/worklog.md`, the glossary and the architecture doc if anything changed.

Keep slices small: if a change touches more than a handful of files, split it.

## Do not

- Do not start the next slice while the current one has failing checks.
- Do not change the architecture silently. A structural change needs an ADR first.

## Exit criteria

- Every item in `.falsework/checklists/delivery.md` is ticked.
- The `lint`, `typecheck`, `test` and `build` commands pass.
- The human answered the Delivery gate.
