# Phase 4: Hardening

**Goal:** security and data safety exist before the first feature depends on them.

## Agent instructions

1. Work through `.falsework/checklists/security.md` item by item. Tick an item only when it is implemented **and** covered by a test or a configuration you can point to.
2. If the profile is `regulated`, also complete `.falsework/checklists/compliance.md`.
3. Use the framework's established mechanisms for authentication, sessions, CSRF and password hashing. Never write your own cryptography.
4. Record each security decision (auth provider, session strategy, encryption) as an ADR.
5. When an item does not apply, agree it with the human and mark it `- [~] n/a: <reason>`.

## Do not

- Do not tick an item because it "should" work. Show the code or test that proves it.
- Do not weaken a check to make it pass.

## Exit criteria

- Every item in the security checklist (and the compliance checklist, if regulated) is `[x]` or `[~] n/a: <reason>`.
- The human answered the Hardening gate.
