# Architecture Decision Records

One file per decision, numbered in order: `0001-use-postgresql.md`.
Create one with `npx @falsework/cli adr "Use PostgreSQL"` or copy `template.md`.

Decisions are never edited after they are accepted. To change one, write a new ADR that supersedes it.

Every dependency of the project must be listed under `dependencies` in an accepted ADR.
Patterns ending in `*` match prefixes, for example `@types/*`.
