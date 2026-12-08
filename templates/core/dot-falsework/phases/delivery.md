# Phase 5: Delivery

**Goal:** build the use cases from `docs/product.md` in small slices the human understands.

## How work is organized

Each slice (one use case, or part of one) lives in its own **git worktree**: a separate folder on its own branch, so the main folder stays untouched until the human reviews and merges.

- The human starts a slice: `npx @falsework/cli slice start <name>`. It creates `../<project>-slices/<name>/` on branch `slice/<name>`, with a spec in `docs/slices/<name>.md`.
- One agent session per slice, opened in that folder. Several slices can run in parallel if they touch different files.
- `npx @falsework/cli slice list` shows the open slices.

## Agent instructions

Inside a slice worktree:

1. **Spec.** Fill `docs/slices/<name>.md`: goal, acceptance criteria, files expected to change. Get the human's OK before writing code.
2. **Test first.** Write the tests for the acceptance criteria and watch them fail.
3. **Implement** the smallest change that makes them pass, inside the existing layers.
4. **Verify.** Run lint, typecheck, test and `npx @falsework/cli check`.
5. **Commit** in small Conventional Commits on the slice branch. Leave nothing uncommitted.
6. **Explain.** Fill "Summary for the human" in the spec: what changed, where, why, and what is risky.
7. **Hand over.** Tell the human the slice is ready. They run `npx @falsework/cli slice finish <name>`, review, and merge with `--merge`. You never merge.

If the slice grows beyond a handful of files, stop and propose splitting it.
Update `docs/glossary.md` and `docs/architecture.md` in the same slice when the change affects them.

## Do not

- Do not start the next slice while the current one has failing checks.
- Do not change the architecture silently. A structural change needs an ADR first.

## Exit criteria

- Every item in `.falsework/checklists/delivery.md` is ticked.
- No slice is left open.
- The `lint`, `typecheck`, `test` and `build` commands pass.
- The human answered the Delivery gate.
