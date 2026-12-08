import { execFileSync } from "node:child_process";
import { chmod } from "node:fs/promises";
import { join } from "node:path";
import { exists, readTextIfExists, writeText } from "./fs.js";
import type { Manifest } from "./manifest.js";

export const HOOKS_DIR = ".githooks";
export const COMMIT_HOOK = `${HOOKS_DIR}/commit-msg`;

function escapeForRegex(value: string): string {
  return value.replace(/[.]/g, "\\.");
}

export function renderCommitHook(manifest: Manifest): string {
  const { types, scopes, maxHeaderLength } = manifest.conventions.commits;
  const asciiOnly = manifest.conventions.language.toLowerCase() === "en";
  return `#!/bin/sh
# Generated from project.yaml (conventions.commits). Change the rules there.
set -eu

types='${types.join("|")}'
scopes='${scopes.map(escapeForRegex).join("|")}'
max_header=${maxHeaderLength}
ascii_only=${asciiOnly ? "true" : "false"}

message=$(sed -e '/^# -* >8 -*$/,$d' -e '/^#/d' "$1")
header=$(printf '%s\\n' "$message" | sed -n '1p')

fail() {
  printf '\\n  Commit rejected: %s\\n\\n' "$1" >&2
  printf '  Format:  <type>(<optional scope>): <subject>\\n' >&2
  printf '  Types:   %s\\n' "$(printf '%s' "$types" | tr '|' ' ')" >&2
  if [ -n "$scopes" ]; then
    printf '  Scopes:  %s\\n' "$(printf '%s' "$scopes" | tr '|' ' ' | tr -d '\\\\')" >&2
  fi
  printf '  Example: feat(invoices): add overdue reminder email\\n' >&2
  printf '  Got:     %s\\n\\n' "$header" >&2
  exit 1
}

case "$header" in
  "Merge "* | "Revert \\""* | "fixup! "* | "squash! "* | "amend! "*) exit 0 ;;
esac

[ -n "$header" ] || fail "empty message"

printf '%s' "$header" | grep -Eq "^($types)(\\([a-z0-9][a-z0-9._/-]*\\))?!?: [^ ]" ||
  fail "header must be <type>(<scope>): <subject>, lowercase type from the list"

scope=$(printf '%s' "$header" | sed -nE 's/^[a-z]+\\(([^)]*)\\).*/\\1/p')
if [ -n "$scopes" ] && [ -n "$scope" ]; then
  printf '%s' "$scope" | grep -Eq "^($scopes)$" || fail "unknown scope \\"$scope\\""
fi

if [ "$ascii_only" = "true" ] && printf '%s' "$header" | LC_ALL=C grep -q '[^ -~]'; then
  fail "write the message in English (no accents or non-ASCII characters)"
fi

[ "\${#header}" -le "$max_header" ] || fail "header has \${#header} characters, the limit is $max_header"

subject=\${header#*: }
case "$subject" in
  [A-Z]*) fail "start the subject with a lowercase letter" ;;
  *.) fail "do not end the subject with a period" ;;
esac

second=$(printf '%s\\n' "$message" | sed -n '2p')
[ -z "$second" ] || fail "leave a blank line between the header and the body"

exit 0
`;
}

function activateHooks(root: string): boolean {
  if (!exists(join(root, ".git"))) {
    return false;
  }
  try {
    execFileSync("git", ["config", "core.hooksPath", HOOKS_DIR], { cwd: root, stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

export interface HookReport {
  written: boolean;
  activated: boolean;
}

export async function writeCommitHook(root: string, manifest: Manifest): Promise<HookReport> {
  const path = join(root, COMMIT_HOOK);
  const content = renderCommitHook(manifest);
  const current = await readTextIfExists(path);
  const written = current?.replace(/\r\n/g, "\n") !== content;
  if (written) {
    await writeText(path, content);
  }
  await chmod(path, 0o755).catch(() => undefined);
  return { written, activated: activateHooks(root) };
}

export async function commitHookUpToDate(root: string, manifest: Manifest): Promise<boolean> {
  const current = await readTextIfExists(join(root, COMMIT_HOOK));
  return current?.replace(/\r\n/g, "\n") === renderCommitHook(manifest);
}
