# Phase 5: Delivery

**Goal:** build the use cases from `docs/product.md` in small slices the human understands.

## How work is organized

Each slice (one use case, or part of one) lives in its own **git worktree**: a separate folder on its own branch, so the main folder stays untouched until the human reviews and merges.

- Start a slice with the `slice_start` tool when the human agrees on what it covers. It creates `../<project>-slices/<name>/` on branch `slice/<name>`, with a spec in `docs/slices/<name>.md`.
- Use `slices.copyEnvFiles` in `project.yaml` to select local development files. List only regular files that Git ignores in both worktrees. Leave the list empty to skip copying.
- One agent session per slice, opened in that folder. Several slices can run in parallel if they touch different files.
- `slice_list` shows the open slices. Each slice gets its own agent session, opened in its folder.

## Agent instructions

Inside a slice worktree:

1. **Spec.** Fill `docs/slices/<name>.md`: goal, acceptance criteria, files expected to change. Get the human's OK before writing code.
2. **Test first.** Write the tests for the acceptance criteria and watch them fail.
3. **Implement** the smallest change that makes them pass, inside the existing layers.
4. **Verify.** Run lint, typecheck, test and `{{cli}} check`.
5. **Commit** in small Conventional Commits on the slice branch. Leave nothing uncommitted.
6. **Explain.** Fill "Summary for the human" in the spec: what changed, where, why, and what is risky.
7. **Hand over.** Call `slice_finish` to verify the slice, then tell the human it is ready. From the main folder, the `slice_merge` tool shows them the change and merges only if they confirm. You never merge on your own.

If the slice grows beyond a handful of files, stop and propose splitting it.
Update `docs/glossary.md` and `docs/architecture.md` in the same slice when the change affects them.

## Do not

- Do not start the next slice while the current one has failing checks.
- Do not change the architecture silently. A structural change needs an ADR first.

## Exit criteria

- Every item in `.falsework/checklists/delivery.md` is ticked.
- No slice is left open.
- The `lint`, `typecheck`, `test` and `build` commands pass.
