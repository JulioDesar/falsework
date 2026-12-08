# Phase 2: Architecture

**Goal:** choose the stack and the structure deliberately, and record why.

## Agent instructions

1. Read `docs/product.md` first. Every recommendation must trace back to a requirement or constraint in it.
2. For each major decision (language and runtime, framework, database, hosting, architecture style, authentication approach), present **two or three options** with concrete trade-offs for _this_ project: cost, complexity, team familiarity, scale, ecosystem maturity. Recommend one and say why. The human decides.
3. Record each decision as an ADR: `npx @falsework/cli adr "Use PostgreSQL"`. Fill every section. Set `status: accepted` only after the human agrees. List the libraries the decision introduces under `dependencies`.
4. Fill `project.yaml`: every `stack` field and `architecture.style`. Use `n/a` when something does not apply. Commands can stay `TBD` until Foundation.
5. Define the layers and the forbidden imports between them in `project.yaml` → `architecture.layers` and `architecture.forbidden`.
6. Fill `docs/architecture.md` and complete `docs/glossary.md`.
7. Prefer boring, well-documented technology. Justify anything new or niche.

## Adopted projects

If code already exists, document the architecture **as it is**, not as it should be. Write one ADR per existing choice (status `accepted`, context "inherited"), and list every risk you find (secrets in code, missing tests, layer violations) in `docs/worklog.md`. Fixing them belongs to later phases.

## Do not

- Do not create source code or install dependencies.
- Do not choose for the human. Recommend, explain, wait.

## Exit criteria

- `docs/architecture.md` and `docs/glossary.md` have no `<!-- fill` markers.
- `project.yaml` has no `TBD` in `stack` or `architecture.style`.
- At least one ADR with `status: accepted`.
- The human answered the Architecture gate.
