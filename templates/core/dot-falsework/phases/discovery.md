# Phase 1: Discovery

**Goal:** agree on the problem, the users, the data and what is out of scope, before any technical choice.

## Agent instructions

1. Interview the human. Ask one or two questions at a time, in their language. Do not move on with vague answers: ask for examples.
2. Write the answers into `docs/product.md`, replacing each `<!-- fill: ... -->` line. Use the human's meaning, written clearly in English.
3. Push back on scope. If the list of use cases is long, propose what to cut from the first version and record it under Non-goals.
4. Ask explicitly about personal and sensitive data, and about regulations (LGPD, GDPR, HIPAA, PCI).
5. Add the main domain terms to `docs/glossary.md` as they come up.

## Adopted projects

If `falsework status` says the project is adopted, code already exists. Read it first, then confirm with the human what it actually does today. Record gaps and surprises under Open questions in `docs/worklog.md`.

## Do not

- Do not suggest languages, frameworks, databases or hosting. That is the next phase.
- Do not create source code, configuration files or dependencies.

## Exit criteria

- `docs/product.md` has no `<!-- fill` markers.
- The human answered the Discovery gate (the `gate` tool shows them the questions).

Then offer to advance; when the human agrees, call the `advance` tool and they confirm in the form.
