# Changelog

## 0.2.0

- Commit message rules: a `commit-msg` git hook generated from `project.yaml` → `conventions.commits` enforces Conventional Commits in English (types, optional scopes, lowercase subject, no final period, header length, blank line before the body).
- New `commits` CI workflow checks every commit of a pull request with the same hook.
- New `commit-hook` rule in `falsework check` fails when the hook drifts from `project.yaml`; `falsework sync` regenerates it.
- `.gitattributes` keeps hooks with LF line endings on Windows.
- TypeScript preset adds a `prepare` script that activates the hook on install.
- `AGENTS.md` forbids `--no-verify` and disabling checks.

## 0.1.0

- First release: `init`, `status`, `check`, `gate`, `advance`, `adr`, `preset typescript`, `sync`, `eject`.
- Profiles: prototype, production, regulated.
- Rules: manifest, early source, dependencies via ADR, env safety, agent files, comments, ASCII identifiers.
