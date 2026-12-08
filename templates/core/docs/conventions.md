# Conventions

These rules apply to every contributor, human or AI. Most of them are enforced by tooling.

## Language

All code, identifiers, file names, commit messages, branch names and technical documentation are written in **English**.
User-facing text (UI copy, emails) follows the product's locale and lives in translation files, not in code.

## Naming

- Names describe intent: `calculateInvoiceTotal`, not `calc` or `doStuff`.
- Use the terms in `docs/glossary.md`. Never introduce a synonym for an existing concept.
- Booleans read as questions: `isActive`, `hasAccess`, `canRetry`.
- No abbreviations except universal ones (`id`, `url`, `http`).

## Comments

Code explains _what_ and _how_. Comments are reserved for _why_.

Allowed:

- A non-obvious constraint: why the code cannot be simpler.
- A workaround for a bug elsewhere, with a link to the issue.
- A legal, security or regulatory requirement.
- Tool directives (`eslint-disable-next-line`, `@ts-expect-error`, `# noqa`) with a reason.

Not allowed:

- Comments that restate the code.
- Commented-out code.
- Section banners and decorative comments.
- `TODO`/`FIXME` without an issue reference: write `TODO(#123)`.

If a comment seems necessary to explain what the code does, rename or extract a function instead.

## Structure

- Files stay under `conventions.maxFileLines` (see `project.yaml`).
- One responsibility per module.
- Respect the layer rules in `project.yaml` → `architecture.forbidden`.

## Errors

- Never swallow errors silently. Handle them or let them propagate.
- Errors returned to users never expose stack traces, SQL or internal identifiers.
- Log errors with context, never with secrets or personal data.

## Configuration and secrets

- Configuration comes from environment variables, validated at startup.
- Every variable is documented in `.env.example` with a fake value.
- Secrets never appear in code, logs, commits or tests.

## Dependencies

- A dependency is added only through an accepted ADR that lists it.
- Prefer the standard library and existing dependencies.
- Versions are locked with a lockfile that is committed.

## Tests

- Every behavior change ships with a test.
- Tests describe behavior, not implementation: `rejects an expired token`, not `test2`.
- Tests do not depend on each other, on the clock or on the network.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and are written in English.
The git hook in `.githooks/commit-msg` rejects anything else locally, and the `commits` CI workflow checks every commit of a pull request.
The allowed types and scopes live in `project.yaml` → `conventions.commits`.

```
<type>(<optional scope>): <subject>

<optional body: what changed and why>

<optional footer: BREAKING CHANGE: ..., Refs: #123>
```

| Type       | Use it for                                              |
| ---------- | ------------------------------------------------------- |
| `feat`     | A new capability for users                              |
| `fix`      | A bug fix                                               |
| `docs`     | Documentation only                                      |
| `style`    | Formatting, no behavior change                          |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf`     | Performance improvement                                 |
| `test`     | Adding or fixing tests                                  |
| `build`    | Build system or dependencies                            |
| `ci`       | CI configuration                                        |
| `chore`    | Maintenance that fits nothing above                     |
| `revert`   | Reverting a previous commit                             |

Rules:

- The subject is imperative, lowercase, without a final period: `fix(auth): reject expired refresh tokens`.
- The header has at most `maxHeaderLength` characters (72 by default).
- A blank line separates the header from the body.
- A breaking change adds `!` after the type or scope (`feat(api)!: remove v1 endpoints`) and explains the migration in a `BREAKING CHANGE:` footer.
- One logical change per commit. If the subject needs "and", split the commit.
- Never bypass the hook with `--no-verify`.
