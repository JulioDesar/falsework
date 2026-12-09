import type { AgentTarget } from "./state.js";

export interface AgentFile {
  path: string;
  content: string;
}

const POINTER =
  "All instructions for this repository live in AGENTS.md at the repository root. Read it before doing anything else and follow it exactly.";

export const AGENT_FILES: Partial<Record<AgentTarget, AgentFile>> = {
  claude: {
    path: "CLAUDE.md",
    content: `# CLAUDE.md\n\n${POINTER}\n\n@AGENTS.md\n`,
  },
  gemini: {
    path: "GEMINI.md",
    content: `# GEMINI.md\n\n${POINTER}\n\n@AGENTS.md\n`,
  },
  cursor: {
    path: ".cursor/rules/agents.mdc",
    content: `---\ndescription: Project instructions\nalwaysApply: true\n---\n\n${POINTER}\n\n@AGENTS.md\n`,
  },
  copilot: {
    path: ".github/copilot-instructions.md",
    content: `# Copilot instructions\n\n${POINTER}\n`,
  },
};
