import { isAbsolute, relative, resolve } from "node:path";
import type { ProjectContext } from "./context.js";
import { toPosix } from "./fs.js";
import { isPast } from "./phases.js";
import { escapeRegExp, PACKAGE_NAME } from "./version.js";

const HUMAN_ONLY =
  "This step belongs to the human. Use the Falsework MCP tool with the same name (it shows the human a form to answer or confirm), or ask the human to run it in a terminal.";

interface ProtectedPath {
  prefix: string;
  reason: string;
}

const PROTECTED_PATHS: ProtectedPath[] = [
  {
    prefix: ".falsework/state.json",
    reason: "Falsework state changes only through `falsework advance`, run by the human.",
  },
  {
    prefix: ".falsework/.pending.json",
    reason: "Pending confirmations are answered by the human, and Falsework records them.",
  },
  { prefix: ".falsework/phases/", reason: "Phase guides are the rules you follow, not something you edit." },
  {
    prefix: ".githooks/",
    reason: "Git hooks are generated from project.yaml. Propose a change to conventions.commits instead.",
  },
  { prefix: ".claude/settings.json", reason: "Agent hooks are managed by `falsework sync`." },
  {
    prefix: ".claude/settings.local.json",
    reason: "Agent settings that could disable hooks are managed by the human.",
  },
  { prefix: ".cursor/hooks.json", reason: "Agent hooks are managed by the human." },
  { prefix: ".agents/hooks.json", reason: "Agent hooks are managed by the human." },
  { prefix: ".mcp.json", reason: "The Falsework MCP server entry is managed by `falsework sync`." },
  { prefix: ".cursor/mcp.json", reason: "The Falsework MCP server entry is managed by `falsework sync`." },
  { prefix: ".vscode/mcp.json", reason: "The Falsework MCP server entry is managed by `falsework sync`." },
  { prefix: ".gemini/settings.json", reason: "Agent settings are managed by the human." },
  { prefix: ".agents/mcp_config.json", reason: "The Falsework MCP server entry is managed by `falsework sync`." },
  { prefix: ".github/workflows/falsework.yml", reason: "Falsework CI is managed by Falsework." },
  { prefix: ".github/workflows/commits.yml", reason: "Commit checks are managed by Falsework." },
  { prefix: ".github/workflows/secrets.yml", reason: "Secret scanning must not be weakened." },
];

const SHELL_PROTECTED = [
  ".falsework/state.json",
  ".falsework/.pending",
  ".falsework/phases",
  ".githooks",
  ".claude/settings",
  ".cursor/hooks.json",
  ".agents/hooks.json",
  "mcp.json",
  "mcp_config.json",
  ".gemini/settings.json",
  "workflows/falsework.yml",
  "workflows/commits.yml",
  "workflows/secrets.yml",
];

const SHELL_WRITE =
  /((?<![0-9&])>|\btee\b|\bsed\s+-[a-z]*i|\bperl\s+-[a-z]*i|\brm\b|\bmv\b|\bcp\b|\btruncate\b|\bchmod\b|\bln\b|\bgit\s+(checkout|restore|rm)\b|writeFile|Set-Content|Out-File|Remove-Item|Move-Item|Copy-Item)/;

const FALSEWORK_CLI = `(${escapeRegExp(PACKAGE_NAME)}(@\\S+)?|\\bfalsework|cli\\.js"?)`;

const COMMAND_RULES: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\bgit\b.*\s--no-verify\b/,
    reason: "Bypassing git hooks is not allowed. Fix the commit message or the failing check instead.",
  },
  {
    pattern: /\bgit\b[^;&|]*\bcommit\b[^;&|]*\s-[a-zA-Z]*n[a-zA-Z]*(\s|$)/,
    reason: "`git commit -n` bypasses git hooks. Fix the commit message or the failing check instead.",
  },
  { pattern: /core\.hooksPath/, reason: "The hooks path is managed by Falsework. Do not change it." },
  { pattern: /disableAllHooks/, reason: "Disabling agent hooks is not allowed." },
  { pattern: new RegExp(`${FALSEWORK_CLI}\\s+(advance|eject)\\b`), reason: HUMAN_ONLY },
  { pattern: new RegExp(`${FALSEWORK_CLI}\\s+slice\\s+finish\\b.*--merge\\b`), reason: HUMAN_ONLY },
];

function relativeToRoot(context: ProjectContext, path: string): string | null {
  const absolute = isAbsolute(path) ? path : resolve(context.root, path);
  const inside = toPosix(relative(context.root, absolute));
  return inside.startsWith("..") || isAbsolute(inside) ? null : inside;
}

function insideDirectory(path: string, directory: string): boolean {
  const base = directory.replace(/\/+$/, "");
  return path === base || path.startsWith(`${base}/`);
}

export function guardPath(context: ProjectContext, path: string): string | null {
  const inside = relativeToRoot(context, path);
  if (inside === null) {
    return null;
  }
  const rule = PROTECTED_PATHS.find(({ prefix }) =>
    prefix.endsWith("/") ? inside.startsWith(prefix) : inside === prefix,
  );
  if (rule !== undefined) {
    return `${inside} is protected. ${rule.reason}`;
  }
  const { state, manifest } = context;
  const codeDirectories = [...manifest.paths.source, ...manifest.paths.tests];
  if (
    !state.adopted &&
    !isPast(state.stage, "architecture") &&
    codeDirectories.some((directory) => insideDirectory(inside, directory))
  ) {
    return `${inside}: no source code during the ${state.stage} phase. Finish the phase first; see .falsework/phases/${state.stage}.md.`;
  }
  return null;
}

export function guardCommand(command: string): string | null {
  const rule = COMMAND_RULES.find(({ pattern }) => pattern.test(command));
  if (rule !== undefined) {
    return rule.reason;
  }
  const target = SHELL_PROTECTED.find((path) => command.includes(path));
  if (target !== undefined && SHELL_WRITE.test(command)) {
    return `${target} is protected. Do not modify it from the shell.`;
  }
  return null;
}
