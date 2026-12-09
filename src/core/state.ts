import { join } from "node:path";
import { FalseworkError } from "./errors.js";
import { exists, readText, writeText } from "./fs.js";
import { isProfile, isStage, type PhaseId, type Profile, type Stage } from "./phases.js";

export const FALSEWORK_DIR = ".falsework";
export const STATE_FILE = join(FALSEWORK_DIR, "state.json");

export const AGENT_TARGETS = ["claude", "cursor", "copilot", "gemini", "antigravity"] as const;
export type AgentTarget = (typeof AGENT_TARGETS)[number];

export interface StageEntry {
  stage: Stage;
  enteredAt: string;
}

export interface State {
  version: 1;
  profile: Profile;
  stage: Stage;
  adopted: boolean;
  agentTargets: AgentTarget[];
  gates: Partial<Record<PhaseId | "graduation", string>>;
  history: StageEntry[];
}

export function isAgentTarget(value: string): value is AgentTarget {
  return (AGENT_TARGETS as readonly string[]).includes(value);
}

export function parseAgents(value: string): AgentTarget[] {
  const requested = value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "");
  const unknown = requested.filter((entry) => !isAgentTarget(entry));
  if (unknown.length > 0) {
    throw new FalseworkError(`Unknown agent target: ${unknown.join(", ")}. Use: ${AGENT_TARGETS.join(", ")}`);
  }
  return [...new Set(requested.filter(isAgentTarget))];
}

export function createState(profile: Profile, agentTargets: AgentTarget[], adopted: boolean, now: Date): State {
  return {
    version: 1,
    profile,
    stage: "discovery",
    adopted,
    agentTargets,
    gates: {},
    history: [{ stage: "discovery", enteredAt: now.toISOString() }],
  };
}

function hasValidShape(
  candidate: Partial<State> | null,
): candidate is Partial<State> & Pick<State, "profile" | "stage"> {
  return (
    candidate !== null &&
    typeof candidate === "object" &&
    candidate.version === 1 &&
    typeof candidate.profile === "string" &&
    isProfile(candidate.profile) &&
    typeof candidate.stage === "string" &&
    isStage(candidate.stage)
  );
}

function parseState(raw: unknown): State {
  const candidate = raw as Partial<State> | null;
  if (!hasValidShape(candidate)) {
    throw new FalseworkError(`${STATE_FILE} is invalid. Restore it from version control.`);
  }
  return {
    version: 1,
    profile: candidate.profile,
    stage: candidate.stage,
    adopted: candidate.adopted === true,
    agentTargets: (candidate.agentTargets ?? []).filter(isAgentTarget),
    gates: candidate.gates ?? {},
    history: candidate.history ?? [],
  };
}

export function isFalseworkProject(root: string): boolean {
  return exists(join(root, STATE_FILE));
}

export async function loadState(root: string): Promise<State> {
  const path = join(root, STATE_FILE);
  if (!exists(path)) {
    throw new FalseworkError("This is not a Falsework project (no .falsework/state.json). Run `falsework init` first.");
  }
  try {
    return parseState(JSON.parse(await readText(path)));
  } catch (error) {
    if (error instanceof FalseworkError) {
      throw error;
    }
    throw new FalseworkError(`${STATE_FILE} is not valid JSON.`);
  }
}

export async function saveState(root: string, state: State): Promise<void> {
  await writeText(join(root, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
}
