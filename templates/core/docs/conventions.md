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

[Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`.
One logical change per commit.
